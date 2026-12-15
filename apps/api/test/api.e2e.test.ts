import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from './test-app';

interface Page {
  items: {
    player_id: number;
    name: string;
    comp_season: string;
    position_group: string | null;
    minutes: number;
    age: number | null;
    key_metrics: { metric_id: string }[];
  }[];
  total: number;
  page: number;
  page_size: number;
  age_unknown_excluded: number | null;
}

let app: INestApplication;
let dataVersion: string;

beforeAll(async () => {
  app = await createTestApp();
  dataVersion = (await request(app.getHttpServer()).get('/health')).body.data_version;
});
afterAll(async () => {
  await app.close();
});

const http = () => request(app.getHttpServer());

describe('GET /health', () => {
  it('reports a readable data_version and the scope, uncached', async () => {
    const res = await http().get('/health').expect(200);
    expect(res.body).toMatchObject({
      status: 'ok',
      scope: 'fixture',
      checks: { duckdb: 'ok', data_version: 'ok' },
    });
    expect(res.body.data_version).toMatch(/\S+/);
    expect(res.headers['cache-control']).toBe('no-store');
  });
});

describe('GET /health with no database', () => {
  it('answers 503 with status error instead of crashing', async () => {
    const broken = await createTestApp({ DUCKDB_PATH: 'definitely/missing.duckdb' });
    try {
      const res = await request(broken.getHttpServer()).get('/health');
      expect(res.status).toBe(503);
      expect(res.body).toMatchObject({
        status: 'error',
        checks: { duckdb: 'fail' },
        data_version: null,
      });
    } finally {
      await broken.close();
    }
  });
});

describe('cross-cutting', () => {
  it('echoes a safe x-request-id and generates one otherwise', async () => {
    const echoed = await http().get('/health').set('x-request-id', 'abc-123').expect(200);
    expect(echoed.headers['x-request-id']).toBe('abc-123');
    const unsafe = await http()
      .get('/health')
      .set('x-request-id', 'bad id\twith spaces')
      .expect(200);
    expect(unsafe.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('returns the standard error body for an unknown route, with the request id and no stack', async () => {
    const res = await http().get('/nope').set('x-request-id', 'req-404').expect(404);
    expect(res.body).toEqual({
      statusCode: 404,
      error: 'not found',
      message: 'Cannot GET /nope',
      requestId: 'req-404',
    });
  });

  it('sets security headers and hides the framework', async () => {
    const res = await http().get('/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('allows only configured CORS origins', async () => {
    const ok = await http().get('/health').set('Origin', 'http://localhost:3000');
    expect(ok.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    const other = await http().get('/health').set('Origin', 'http://evil.example');
    expect(other.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('rejects an oversized body with the standard 413 shape', async () => {
    const res = await http()
      .post('/health')
      .send({ pad: 'x'.repeat(40_000) });
    expect(res.status).toBe(413);
    expect(res.body).toMatchObject({ statusCode: 413, requestId: expect.any(String) });
  });

  it('serves the OpenAPI document with the three endpoints', async () => {
    const res = await http().get('/docs-json').expect(200);
    expect(Object.keys(res.body.paths)).toEqual(
      expect.arrayContaining(['/health', '/meta', '/players/search']),
    );
  });
});

describe('GET /meta/reliability', () => {
  it('lists each metric with its split-half r and the minutes it needs, cached per data version', async () => {
    const res = await http().get('/meta/reliability').expect(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThan(0);
    expect(res.body[0]).toEqual({
      metric_id: expect.any(String),
      label: expect.any(String),
      r_half: expect.toSatisfy((v: unknown) => v === null || typeof v === 'number'),
      n_players: expect.any(Number),
      minutes_to_reliable: expect.toSatisfy((v: unknown) => v === null || typeof v === 'number'),
    });
    // Label comes from the catalogue, not the raw id.
    expect(res.body.every((r: { label: string }) => r.label.length > 0)).toBe(true);
    // Shortest need first; unmeasured metrics last.
    const mins = res.body.map((r: { minutes_to_reliable: number | null }) => r.minutes_to_reliable);
    const measured = mins.filter((m: number | null) => m !== null);
    expect(measured).toEqual([...measured].sort((a: number, b: number) => a - b));
    expect(mins.slice(measured.length).every((m: number | null) => m === null)).toBe(true);
    expect(res.headers['cache-control']).toContain('public');
  });

  it('answers an unknown competition-season with an empty list', async () => {
    const res = await http().get('/meta/reliability?comp=0_0').expect(200);
    expect(res.body).toEqual([]);
  });
});

describe('GET /meta', () => {
  it('returns version, coverage, age coverage and attribution', async () => {
    const res = await http().get('/meta').expect(200);
    expect(res.body.data_version).toBe(dataVersion);
    expect(res.body.scope).toBe('fixture');
    expect(res.body.competitions.length).toBeGreaterThan(0);
    expect(res.body.coverage[0]).toMatchObject({
      claimed: expect.any(Number),
      retrieved: expect.any(Number),
    });
    expect(res.body.age_coverage.pct).toBeGreaterThanOrEqual(0);
    expect(res.body.attribution).toMatchObject({
      text: 'Data provided by StatsBomb',
      logo_required: true,
    });
    expect(res.headers['cache-control']).toBe('public, max-age=60, stale-while-revalidate=86400');
  });

  it('answers a matching If-None-Match with 304 and no body', async () => {
    const first = await http().get('/meta').expect(200);
    expect(first.headers['etag']).toBe(
      `"${dataVersion}-${first.headers['etag']?.split('-')[1]?.replace('"', '')}"`,
    );
    const second = await http()
      .get('/meta')
      .set('If-None-Match', first.headers['etag']!)
      .expect(304);
    expect(second.text).toBe('');
  });
});

describe('GET /players/search', () => {
  it('returns paged rows with key metrics for the position group', async () => {
    const res = await http().get('/players/search').expect(200);
    const page = res.body as Page;
    expect(page.total).toBeGreaterThan(0);
    expect(page.page_size).toBe(20);
    const outfield = page.items.find((i) => i.position_group === 'ST');
    if (outfield) expect(outfield.key_metrics.map((m) => m.metric_id)).toContain('np_goals');
    // default sort is minutes descending
    const minutes = page.items.map((i) => i.minutes);
    expect(minutes).toEqual([...minutes].sort((a, b) => b - a));
    expect(res.headers['cache-control']).toContain('public');
  });

  it('caches per data_version: a repeat is a HIT and a reordered query shares the entry', async () => {
    const a = await http().get('/players/search?pos=CB&pageSize=5').expect(200);
    expect(a.headers['x-cache']).toBe('MISS');
    const b = await http().get('/players/search?pageSize=5&pos=CB').expect(200);
    expect(b.headers['x-cache']).toBe('HIT');
    expect(b.body).toEqual(a.body);
  });

  it('filters by position and minimum minutes', async () => {
    const all = (await http().get('/players/search?pageSize=50').expect(200)).body as Page;
    const cut = all.items[Math.floor(all.items.length / 2)]!.minutes;
    const res = (await http().get(`/players/search?minMinutes=${cut}&pageSize=50`).expect(200))
      .body as Page;
    expect(res.items.every((i) => i.minutes >= cut)).toBe(true);
    const gk = (await http().get('/players/search?pos=GK').expect(200)).body as Page;
    expect(gk.items.every((i) => i.position_group === 'GK')).toBe(true);
  });

  it('matches names ignoring case and accents, and treats % literally', async () => {
    const all = (await http().get('/players/search?pageSize=50').expect(200)).body as Page;
    const target = all.items[0]!;
    const fragment = target.name.slice(1, 5).toUpperCase();
    const hit = (
      await http()
        .get(`/players/search?q=${encodeURIComponent(fragment)}`)
        .expect(200)
    ).body as Page;
    expect(hit.items.some((i) => i.player_id === target.player_id)).toBe(true);
    const literal = (await http().get('/players/search?q=%25').expect(200)).body as Page;
    expect(literal.total).toBe(0);
  });

  it('paginates without overlap and reports the total on an out-of-range page', async () => {
    const p1 = (await http().get('/players/search?pageSize=5&page=1&sort=name&dir=asc').expect(200))
      .body as Page;
    const p2 = (await http().get('/players/search?pageSize=5&page=2&sort=name&dir=asc').expect(200))
      .body as Page;
    const ids1 = new Set(p1.items.map((i) => i.player_id));
    expect(p2.items.every((i) => !ids1.has(i.player_id))).toBe(true);
    const beyond = (await http().get('/players/search?pageSize=5&page=9999').expect(200))
      .body as Page;
    expect(beyond.items).toEqual([]);
    expect(beyond.total).toBe(p1.total);
  });

  it('sorts by a metric value, as a total by default and per 90 on request, nulls last', async () => {
    type R = { items: { sort_metric?: { total: number | null; per90: number | null } }[] };
    const total = (await http().get('/players/search?sort=assists&pageSize=50').expect(200))
      .body as R & { sort: string };
    expect(total.sort).toBe('assists');
    const totals = total.items.map((i) => i.sort_metric?.total ?? null).filter((v) => v !== null);
    expect(totals.length).toBeGreaterThan(1);
    expect(totals).toEqual([...totals].sort((a, b) => (b as number) - (a as number)));
    const per90 = (
      await http().get('/players/search?sort=assists&basis=per90&pageSize=50').expect(200)
    ).body as R;
    const rates = per90.items.map((i) => i.sort_metric?.per90 ?? null).filter((v) => v !== null);
    expect(rates).toEqual([...rates].sort((a, b) => (b as number) - (a as number)));
    await http().get('/players/search?sort=assists&basis=bogus').expect(400);
  });

  it('always adds the sort metric to the row, so the sorted value is shown even for a key metric', async () => {
    type Row = {
      key_metrics: { metric_id: string }[];
      sort_metric?: { metric_id: string; per90: number | null; percentile: number | null };
    };
    let sawSortMetric = false;
    for (const sort of ['np_shots', 'key_passes']) {
      const res = (await http().get(`/players/search?sort=${sort}&pageSize=50`).expect(200))
        .body as {
        items: Row[];
      };
      const withValue = res.items.filter((r) => r.key_metrics.length > 0);
      expect(withValue.length).toBeGreaterThan(0);
      for (const row of withValue) {
        expect(row.sort_metric?.metric_id).toBe(sort);
        sawSortMetric = true;
      }
    }
    expect(sawSortMetric).toBe(true);
    const byName = (await http().get('/players/search?sort=name').expect(200)).body as {
      items: Row[];
    };
    expect(byName.items.every((r) => r.sort_metric === undefined)).toBe(true);
  });

  it('counts players excluded only for an unknown age when an age filter is set', async () => {
    const res = (await http().get('/players/search?ageMin=18&ageMax=40').expect(200)).body as Page;
    expect(res.age_unknown_excluded).toEqual(expect.any(Number));
    expect(res.items.every((i) => i.age !== null)).toBe(true);
    const none = (await http().get('/players/search').expect(200)).body as Page;
    expect(none.age_unknown_excluded).toBeNull();
  });

  it.each([
    ['q too long', `q=${'a'.repeat(81)}`],
    ['pageSize over the cap', 'pageSize=51'],
    ['unknown position', 'pos=XX'],
    ['unknown sort key', 'sort=drop_table'],
    ['inverted age range', 'ageMin=30&ageMax=20'],
    ['non-numeric page', 'page=abc'],
  ])('rejects %s with a 400 listing the issue', async (_name, qs) => {
    const res = await http().get(`/players/search?${qs}`).expect(400);
    expect(res.body).toMatchObject({
      statusCode: 400,
      message: 'Request validation failed',
      requestId: expect.any(String),
    });
    expect(res.body.issues.length).toBeGreaterThan(0);
  });

  it('is not injectable through q', async () => {
    const res = await http()
      .get(`/players/search?q=${encodeURIComponent("x' OR 1=1 --")}`)
      .expect(200);
    expect(res.body.total).toBe(0);
  });
});

describe('throttling', () => {
  it('returns 429 in the standard shape once the per-minute limit is spent', async () => {
    const limited = await createTestApp({ RATE_LIMIT_DEFAULT_PER_MIN: '3' });
    try {
      const statuses: number[] = [];
      for (let i = 0; i < 5; i++)
        statuses.push((await request(limited.getHttpServer()).get('/meta')).status);
      expect(statuses.slice(0, 3)).toEqual([200, 200, 200]);
      expect(statuses.slice(3)).toEqual([429, 429]);
      const res = await request(limited.getHttpServer()).get('/meta');
      expect(res.body).toMatchObject({ statusCode: 429, requestId: expect.any(String) });
      // /health is exempt so probes never get throttled
      await request(limited.getHttpServer()).get('/health').expect(200);
    } finally {
      await limited.close();
    }
  });
});
