import http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { StreamRegistry } from '../src/common/stream-registry';
import { ReplayService } from '../src/replay/replay.service';
import { createTestApp } from './test-app';

/** Synthetic fixture A (comp-season 9001_1): match 9000001 is Alpha (901) 2-1 Beta (902), 180 events (idx 1..180). */
const MATCH = 9000001;
const LAST_IDX = 180;

interface Frame {
  idx: number;
  final: boolean;
  t_ms: number;
  score: { home: number; away: number };
  xg: { home: number; away: number } | null;
  sub_impact: { available: boolean }[] | null;
  event: {
    type: string;
    key_pass_player_id: number | null;
    aerial_won: boolean;
    aerial_lost: boolean;
    counterpress: boolean;
  };
}
interface SseMessage {
  id?: string;
  event?: string;
  data: string;
}

function parseSse(text: string): SseMessage[] {
  return text
    .split('\n\n')
    .filter((b) => b.trim() && !b.startsWith(':'))
    .map((block) => {
      const msg: SseMessage = { data: '' };
      for (const line of block.split('\n')) {
        if (line.startsWith('id:')) msg.id = line.slice(3).trim();
        else if (line.startsWith('event:')) msg.event = line.slice(6).trim();
        else if (line.startsWith('data:')) msg.data += line.slice(5).trim();
      }
      return msg;
    });
}

/** An open SSE connection driven by hand, so a test can read what has arrived so far and then abort. */
class Stream {
  status = 0;
  headers: http.IncomingHttpHeaders = {};
  private text = '';
  ended = false;
  private res: http.IncomingMessage | undefined;
  private readonly req: http.ClientRequest;

  constructor(port: number, path: string, headers: http.OutgoingHttpHeaders = {}) {
    this.req = http.get({ port, path, headers, agent: false }, (res) => {
      this.res = res;
      this.status = res.statusCode ?? 0;
      this.headers = res.headers;
      res.setEncoding('utf8');
      res.on('data', (c: string) => (this.text += c));
      res.on('end', () => (this.ended = true));
      res.on('close', () => (this.ended = true));
    });
    this.req.on('error', () => (this.ended = true));
  }

  get messages(): SseMessage[] {
    return parseSse(this.text);
  }
  get frames(): Frame[] {
    return this.messages.filter((m) => !m.event).map((m) => JSON.parse(m.data) as Frame);
  }
  get body(): string {
    return this.text;
  }
  abort(): void {
    this.req.destroy();
    this.res?.destroy();
  }
}

/** Real I/O has to run between fake-timer advances, and `vi.waitFor` would advance the fake clock itself. */
async function until(predicate: () => boolean, label: string): Promise<void> {
  const deadline = Date.now() + 5_000;
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${label}`);
    await new Promise((r) => setImmediate(r));
  }
}
async function pump(ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
}

/**
 * The first frame waits on a (faked) 0 ms timer that exists only once the server has loaded the
 * match and subscribed, and the response headers go out with that first write; so keep ticking
 * the fake clock until a frame arrives.
 */
async function firstFrame(s: Stream): Promise<void> {
  const deadline = Date.now() + 5_000;
  while (s.frames.length < 1) {
    if (Date.now() > deadline) throw new Error('timed out waiting for the first frame');
    await pump(0);
  }
}

/** Plays a stream to its end: each round advances the fake clock one second, then lets I/O run. */
async function playToEnd(s: Stream): Promise<void> {
  const deadline = Date.now() + 8_000;
  while (!s.ended) {
    if (Date.now() > deadline) throw new Error('timed out playing the stream to its end');
    await pump(1_000);
  }
}

const portOf = (app: INestApplication): number =>
  (app.getHttpServer().address() as AddressInfo).port;

describe('matches', () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });
  const api = () => request(app.getHttpServer());

  it('lists matches newest first, filtered by team', async () => {
    const all = await api().get('/matches').expect(200);
    expect(all.body.map((m: { match_id: number }) => m.match_id)).toEqual([9000002, 9000001]);
    expect(all.body[1]).toMatchObject({
      comp_season: '9001_1',
      match_date: '2099-08-10',
      home: { team_id: 901, name: 'Synthetic FC Alpha' },
      away: { team_id: 902 },
      home_score: 2,
      away_score: 1,
    });
    expect(all.headers['etag']).toBeDefined();

    const beta = await api().get('/matches?team=902').expect(200);
    expect(beta.body).toHaveLength(2);
    expect((await api().get('/matches?team=999').expect(200)).body).toEqual([]);
    await api().get('/matches?comp=nope').expect(404);
  });

  it('returns lineups, substitutions with names, and the replay duration', async () => {
    const res = await api().get(`/matches/${MATCH}`).expect(200);
    expect(res.body).toMatchObject({
      match_id: MATCH,
      home_score: 2,
      away_score: 1,
      duration_ms: 5_750_000,
      replay_enabled: true,
    });
    expect(res.body.lineups.home.length).toBeGreaterThan(10);
    expect(res.body.lineups.home[0]).toMatchObject({ started: true });
    expect(res.body.lineups.home[0]).toHaveProperty('nickname');
    // Starters carry their Starting XI position; a substitute carries the first position he played.
    const byId = (id: number) =>
      res.body.lineups.home.find((p: { player_id: number }) => p.player_id === id);
    expect(byId(90101)).toMatchObject({ position: 'Goalkeeper' });
    expect(byId(90102)).toMatchObject({ position: 'Right Back' });
    expect(byId(90113)).toMatchObject({ started: false, position: expect.any(String) });
    expect(res.body.formations).toEqual({ home: '4-3-3', away: '4-3-3' });
    expect(res.body.substitutions).toHaveLength(3);
    expect(res.body.substitutions[0]).toMatchObject({
      side: 'home',
      minute: 46,
      player_off: { player_id: 90109 },
      player_on: { player_id: 90113 },
    });
    expect(res.body.substitutions[0].player_on.name).toEqual(expect.any(String));
    await api().get('/matches/123').expect(404);
    await api().get('/matches/abc').expect(400);
  });
});

describe('GET /matches/:id/replay', () => {
  let app: INestApplication;
  let port: number;
  const open: Stream[] = [];
  const stream = (path: string, headers?: http.OutgoingHttpHeaders): Stream => {
    const s = new Stream(port, path, headers);
    open.push(s);
    return s;
  };

  beforeAll(async () => {
    app = await createTestApp();
    await app.listen(0, '127.0.0.1');
    port = portOf(app);
  });
  afterAll(async () => {
    await app.close();
  });
  // Only the clock's own timers are faked: the HTTP stack keeps running on real I/O.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });
  afterEach(async () => {
    open.splice(0).forEach((s) => s.abort());
    vi.useRealTimers();
    await until(() => app.get(StreamRegistry).count() === 0, 'streams to close');
  });

  it('streams frames in event order with SSE ids, ends with an `end` event, and carries the final score', async () => {
    const s = stream(`/matches/${MATCH}/replay?from=160&speed=20`);
    await firstFrame(s);
    expect(s.status).toBe(200);
    expect(s.headers['content-type']).toMatch(/text\/event-stream/);

    await playToEnd(s);

    const ids = s.frames.map((f) => f.idx);
    expect(ids[0]).toBe(160);
    expect(ids).toEqual([...ids].sort((a, b) => a - b));
    expect(ids.at(-1)).toBe(LAST_IDX);
    expect(s.messages.filter((m) => !m.event).map((m) => m.id)).toEqual(ids.map(String));
    expect(s.messages.at(-1)).toMatchObject({ event: 'end' });

    const last = s.frames.at(-1)!;
    expect(last.final).toBe(true);
    // The running score must close on the real result: 2-1.
    expect(last.score).toEqual({ home: 2, away: 1 });
    expect(last.xg).not.toBeNull();
    // A resumed stream still carries the full sub-impact state on its first frame.
    expect(s.frames[0]?.sub_impact).toHaveLength(3);
  });

  it('plays the whole match from the start with a score that only ever goes up', async () => {
    const s = stream(`/matches/${MATCH}/replay?speed=20`);
    await playToEnd(s);

    expect(s.frames).toHaveLength(LAST_IDX);
    expect(s.frames.map((f) => f.idx)).toEqual(Array.from({ length: LAST_IDX }, (_, i) => i + 1));
    const totals = s.frames.map((f) => f.score.home + f.score.away);
    expect(totals).toEqual([...totals].sort((a, b) => a - b));
    expect(s.frames[0]?.score).toEqual({ home: 0, away: 0 });
    expect(s.frames.at(-1)?.score).toEqual({ home: 2, away: 1 });
  });

  it('resumes after Last-Event-ID, which wins over `from`', async () => {
    const s = stream(`/matches/${MATCH}/replay?from=1&speed=20`, { 'Last-Event-ID': '176' });
    await playToEnd(s);
    expect(s.frames.map((f) => f.idx)).toEqual([177, 178, 179, 180]);
  });

  it('sends just `end` when resuming after the last event', async () => {
    const s = stream(`/matches/${MATCH}/replay?speed=20`, { 'Last-Event-ID': String(LAST_IDX) });
    await playToEnd(s);
    expect(s.frames).toEqual([]);
    expect(s.messages).toEqual([expect.objectContaining({ event: 'end' })]);
  });

  it('carries the key-pass player on shots and no longer takes a focus player', async () => {
    const s = stream(`/matches/${MATCH}/replay?speed=20`);
    await playToEnd(s);
    const shots = s.frames.filter((f) => f.event.type === 'Shot');
    expect(shots.length).toBeGreaterThan(0);
    expect(shots.some((f) => f.event.key_pass_player_id !== null)).toBe(true);
    expect(
      s.frames
        .filter((f) => f.event.type !== 'Shot')
        .every((f) => f.event.key_pass_player_id === null),
    ).toBe(true);
    expect(s.frames.every((f) => !('focus' in f))).toBe(true);
  });

  it('flags aerial wins and losses and counterpresses on the events that have them', async () => {
    const s = stream(`/matches/${MATCH}/replay?speed=20`);
    await playToEnd(s);
    const ev = s.frames.map((f) => f.event);
    expect(
      ev.every((e) =>
        [e.aerial_won, e.aerial_lost, e.counterpress].every((b) => typeof b === 'boolean'),
      ),
    ).toBe(true);
    expect(ev.some((e) => e.aerial_won)).toBe(true);
    expect(ev.some((e) => e.counterpress && e.type === 'Pressure')).toBe(true);
    expect(ev.filter((e) => e.aerial_lost).every((e) => e.type === 'Duel')).toBe(true);
  });

  it('validates speed, from and the match id', async () => {
    const bad = stream(`/matches/${MATCH}/replay?speed=7`);
    const unknown = stream('/matches/123/replay');
    await until(() => bad.status !== 0 && unknown.status !== 0, 'headers');
    expect(bad.status).toBe(400);
    expect(unknown.status).toBe(404);
  });

  it('abort mid-stream leaves 0 open streams and 0 clock timers', async () => {
    const registry = app.get(StreamRegistry);
    const replay = app.get(ReplayService);
    const s = stream(`/matches/${MATCH}/replay?speed=1`);

    await firstFrame(s);
    await pump(3_000);
    expect(s.frames.length).toBeGreaterThan(1);
    expect(registry.count('replay')).toBe(1);
    expect(replay.activeTimers).toBe(1);

    s.abort();
    await until(() => registry.count('replay') === 0, 'stream to be released');
    expect(replay.activeTimers).toBe(0);

    // No frame is written after the abort, even when the clock would have fired.
    await pump(60_000);
    expect(replay.activeTimers).toBe(0);
  });
});

describe('replay limits', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('answers 404 when REPLAY_ENABLED is false', async () => {
    const app = await createTestApp({ REPLAY_ENABLED: 'false' });
    try {
      await request(app.getHttpServer()).get(`/matches/${MATCH}/replay`).expect(404);
      const detail = await request(app.getHttpServer()).get(`/matches/${MATCH}`).expect(200);
      expect(detail.body.replay_enabled).toBe(false);
    } finally {
      await app.close();
    }
  });

  it('refuses a stream over the per-IP cap with 429, and frees the slot when one closes', async () => {
    const app = await createTestApp({ REPLAY_MAX_STREAMS_PER_IP: '1' });
    await app.listen(0, '127.0.0.1');
    const port = portOf(app);
    const registry = app.get(StreamRegistry);
    try {
      const first = new Stream(port, `/matches/${MATCH}/replay?speed=1`);
      await firstFrame(first);

      const second = new Stream(port, `/matches/${MATCH}/replay?speed=1`);
      await until(() => second.status !== 0, 'second headers');
      expect(second.status).toBe(429);

      first.abort();
      await until(() => registry.count() === 0, 'slot to free');
      const third = new Stream(port, `/matches/${MATCH}/replay?speed=1`);
      await firstFrame(third);
      third.abort();
      await until(() => registry.count() === 0, 'slot to free again');
    } finally {
      await app.close();
    }
  });

  it('completes open streams on shutdown instead of waiting for them forever', async () => {
    const app = await createTestApp();
    await app.listen(0, '127.0.0.1');
    const registry = app.get(StreamRegistry);
    const replay = app.get(ReplayService);
    const s = new Stream(portOf(app), `/matches/${MATCH}/replay?speed=1`);
    await firstFrame(s);
    expect(registry.count()).toBe(1);

    await app.close();
    await until(() => s.ended, 'client to see the stream end');
    expect(registry.count()).toBe(0);
    expect(replay.activeTimers).toBe(0);
    // Shutdown is not the match ending: no `end` event, so EventSource reconnects and resumes.
    expect(s.messages.some((m) => m.event === 'end')).toBe(false);
  });
});

describe('replay refusals with real timers', () => {
  // Real timers matter here: Nest sends the stream's headers from a setTimeout(0), which the faked
  // tests above never fire before the handler has finished, so they cannot see an early 200.
  const path = `/matches/${MATCH}/replay?speed=1`;
  let app: INestApplication;
  let registry: StreamRegistry;
  const open: Stream[] = [];
  const stream = (url: string, on = app): Stream => {
    const s = new Stream(portOf(on), url);
    open.push(s);
    return s;
  };
  const answered = (s: Stream) => until(() => s.status !== 0, 'headers');
  const refusal = async (s: Stream): Promise<string> => {
    await until(() => s.ended, 'the refusal body');
    return (JSON.parse(s.body) as { message: string }).message;
  };

  beforeAll(async () => {
    app = await createTestApp({ REPLAY_MAX_STREAMS_PER_IP: '1' });
    await app.listen(0, '127.0.0.1');
    registry = app.get(StreamRegistry);
  });
  afterAll(async () => {
    await app.close();
  });
  afterEach(async () => {
    open.splice(0).forEach((s) => s.abort());
    await until(() => registry.count() === 0, 'streams to close');
  });

  it('answers 404 for an unknown match', async () => {
    const s = stream('/matches/123/replay');
    await answered(s);
    expect(s.status).toBe(404);
    expect(s.headers['content-type']).toMatch(/application\/json/);
    expect(await refusal(s)).toBe('No match with id 123.');
  });

  it('answers 429 over the per-IP cap, and frees the slot when the open stream closes', async () => {
    const first = stream(path);
    await until(() => first.frames.length > 0, 'the first frame');

    const second = stream(path);
    await answered(second);
    expect(second.status).toBe(429);
    expect(await refusal(second)).toBe('At most 1 replays can run at once from one address.');

    first.abort();
    await until(() => registry.count() === 0, 'slot to free');
    const third = stream(path);
    await answered(third);
    expect(third.status).toBe(200);
  });

  it('answers 404 when REPLAY_ENABLED is false', async () => {
    const off = await createTestApp({ REPLAY_ENABLED: 'false' });
    try {
      await off.listen(0, '127.0.0.1');
      const s = stream(path, off);
      await answered(s);
      expect(s.status).toBe(404);
      expect(await refusal(s)).toBe('Replay is switched off on this deployment.');
    } finally {
      await off.close();
    }
  });

  it('gives the slot back after a request that fails validation', async () => {
    const bad = stream(`/matches/${MATCH}/replay?speed=7`);
    await answered(bad);
    expect(bad.status).toBe(400);
    await until(() => registry.count() === 0, 'slot to free');

    const good = stream(path);
    await answered(good);
    expect(good.status).toBe(200);
  });

  it('holds no slot and arms no timer when the client leaves while the match loads', async () => {
    const replay = app.get(ReplayService);
    let gone = false;
    app
      .getHttpServer()
      .once('request', (_req: http.IncomingMessage, res: http.ServerResponse) =>
        res.once('close', () => (gone = true)),
      );
    let finishLoad!: () => void;
    const held = new Promise<void>((resolve) => (finishLoad = resolve));
    const load = replay.load.bind(replay);
    const spy = vi.spyOn(replay, 'load').mockImplementation(async (matchId) => {
      await held;
      return load(matchId);
    });
    try {
      const s = stream(path);
      await until(() => spy.mock.calls.length === 1, 'the load to start');
      s.abort();
      await until(() => gone, 'the server to see the client leave');
      finishLoad();
      await spy.mock.results[0]!.value;
      await new Promise((r) => setTimeout(r, 50));
      expect(registry.count('replay')).toBe(0);
      expect(replay.activeTimers).toBe(0);
    } finally {
      finishLoad();
      spy.mockRestore();
    }
  });
});
