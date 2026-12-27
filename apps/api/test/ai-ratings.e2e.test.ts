/** The position ratings as the chat's tools show them, against the player page's Rating card. */
import type { INestApplication } from '@nestjs/common';
import type { Card } from '@scoutlens/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AgentService } from '../src/ai/agent/agent.service';
import { runChat, type ChatLlm } from '../src/ai/agent/chat-loop';
import type { DataOutcome } from '../src/ai/agent/data/figures';
import { ScoutDataService } from '../src/ai/agent/data/scout-data.service';
import { getCardTool } from '../src/ai/agent/tools/get-card';
import { evidenceText, toResult } from '../src/ai/agent/tools/register';
import type { AgentDeps } from '../src/ai/agent/tools/types';
import { FactRegistry } from '../src/ai/grounding/facts';
import { RATING_LIMITS } from '../src/players/rating-card';
import { PlayersService } from '../src/players/players.service';
import { TeamsService } from '../src/teams/teams.service';
import { createRatingsDb, POOL, WIDE } from './seed-ratings';
import { createTestApp } from './test-app';

let app: INestApplication;
let data: ScoutDataService;

beforeAll(async () => {
  app = await createTestApp({ DUCKDB_PATH: await createRatingsDb() });
  data = app.get(ScoutDataService, { strict: false });
});
afterAll(async () => {
  await app.close();
});

/* eslint-disable @typescript-eslint/no-explicit-any */
const body = (outcome: DataOutcome) => outcome.data as any;
const report = async (name: string) => body(await data.playerReport({ name }));
const pageRatings = async (id: number) => {
  const res = await request(app.getHttpServer()).get(`/players/${id}/dashboard`).expect(200);
  return (res.body.charts as Card[]).find((c) => c.id === 'rating')!;
};
/** One card as the model reads it. */
const cardText = async (view: 'player' | 'team', id: number, card_id: string) => {
  const deps = {
    players: app.get(PlayersService, { strict: false }),
    teams: app.get(TeamsService, { strict: false }),
  } as unknown as AgentDeps;
  const outcome = await getCardTool.run({ view, id, card_id }, deps);
  const registry = new FactRegistry();
  const text = evidenceText(toResult('q1', 'get_card', {}, outcome), registry, 100_000);
  return { text, facts: registry.all() };
};

describe('player_report', () => {
  it.each([
    [201, 'Cole Stopper'],
    [301, 'Six One'],
    [302, 'Eight One'],
    [304, 'Mixed Mo'],
  ])('shows the figures of the Rating card for player %i', async (id, name) => {
    const { position_rating: shown } = await report(name);
    const kpis = (await pageRatings(id)).kpis as any[];
    for (const [entry, kpi] of [shown, shown.other_group].map((e, i) => [e, kpis[i]] as const)) {
      expect(entry === undefined).toBe(kpi === undefined);
      if (!kpi) continue;
      expect(entry.rating.value).toBe(kpi.score);
      expect(entry.rank).toMatchObject({ value: kpi.rank, of: kpi.pool_size });
      expect([entry.defending?.value, entry.on_the_ball?.value]).toEqual(
        kpi.parts.length ? kpi.parts.map((p: any) => p.score) : [undefined, undefined],
      );
    }
  });

  it('gives the rating stats of a 6 the pool percentile and name, and no other stat', async () => {
    const out = await report('Six One');
    expect(out.metric_groups.defending.tackles_won).toMatchObject({
      percentile: POOL,
      pool: 'holding midfielders',
    });
    expect(out.percentiles_against).toBe(
      'all midfielders, except where a figure names holding midfielders',
    );
    const back = await report('Cole Stopper');
    expect(back.metric_groups.defending.interceptions.pool).toBeUndefined();
  });

  it('says why a player has no rating', async () => {
    const out = await report('Short Season');
    expect(out.position_rating.none).toContain('900 minutes');
    expect(out.position_rating.minutes_needed.value).toBe(900);
    expect(out.metric_groups.defending.tackles_won).toMatchObject({ percentile: WIDE });
  });

  it('marks a player between roles, whose other rank proves no first place', async () => {
    const { position_rating: shown } = await report('Mixed Mo');
    expect(shown).toMatchObject({ between_roles: true, rank: { unit: 'rank' } });
    expect(shown.other_group.rank.unit).toBe('would rank');
  });
});

describe('rank_players', () => {
  const best = (args: Parameters<ScoutDataService['rankPlayers']>[0]) =>
    data.rankPlayers({ ...args, order_by: 'position_rating', limit: 8 }).then(body);

  it('orders one midfield group by rating, with the ranks of the player page', async () => {
    const { players } = await best({ midfield: 'eight' });
    expect(players.map((p: any) => p.name)).toEqual([
      'Eight One',
      'Own Eight',
      'Mixed Mo',
      'Eight Two',
    ]);
    expect(players.map((p: any) => p.rank?.value)).toEqual([1, 2, undefined, 3]);
    expect(players[2]).toMatchObject({ between_roles: true });
    expect(players[2].position_rating.would_rank).toMatchObject({ unit: 'would rank', of: 4 });
    expect(players[2].position_rating.would_rank.value).toBe(
      (await pageRatings(304)).kpis[1]!['rank'],
    );
  });

  it('orders centre-backs, and keeps the rating rank in a narrowed list', async () => {
    const { players } = await best({ position: ['CB'], team: 'Team 11' });
    expect(players.map((p: any) => [p.name, p.rank.value])).toEqual([
      ['Cole Stopper', 1],
      ['Dan Passer', 3],
    ]);
  });

  it('limits a metric list to 6s, with the pool percentiles', async () => {
    const out = body(await data.rankPlayers({ midfield: 'six', metrics: ['tackles_won'] }));
    expect(out.players).toHaveLength(4);
    expect(out.players[0].metrics.tackles_won).toMatchObject({
      percentile: POOL,
      pool: 'holding midfielders',
    });
    expect(out.players[0].rank.unit).toBe('place');
    expect(out.players.find((p: any) => p.name === 'Mixed Mo').between_roles).toBe(true);
  });

  it('refuses a rating order across groups, and a midfield group for another position', async () => {
    await expect(best({})).rejects.toThrow('one group at a time');
    await expect(best({ position: ['CB', 'DM_CM'] })).rejects.toThrow('one group at a time');
    await expect(best({ position: ['ST'], midfield: 'six' })).rejects.toThrow('DM_CM');
  });
});

describe('team_report', () => {
  it('gives the rated positions an average rating and the others a percentile', async () => {
    const out = body(await data.teamReport({ name: 'Team 10' }));
    const rows = out.position_strength_best_first as any[];
    const back = rows.find((r) => r.position === 'CB');
    expect(back.percentile).toBeUndefined();
    expect(back.rating).toMatchObject({
      value: 20,
      unit: 'rating out of 100',
      band: 'below_average',
      label: 'Team 10 centre-back average rating',
    });
  });
});

describe('get_card', () => {
  it('scores the Rating card out of 100 and names the pool of each percentile', async () => {
    const { text, facts } = await cardText('player', 304, 'rating');
    expect(text).toContain('65 out of 100');
    expect(text).not.toContain('pool size');
    expect(text).toContain('of 4 box-to-box or playmaker midfielders');
    const percentiles = facts.filter((f) => f.unit === 'percentile');
    expect(percentiles.length).toBeGreaterThan(0);
    for (const f of percentiles)
      expect(f.evidence.field).toMatch(/percentile among .+midfielders$/);
  });

  it.each(['radar', 'key_metrics_table'])('names the pool on the %s card', async (card) => {
    const { text, facts } = await cardText('player', 301, card);
    expect(text).toContain(`${POOL}th percentile among holding midfielders`);
    expect(text).not.toContain('4 holding midfielders');
    for (const f of facts.filter((x) => x.unit === 'percentile'))
      expect(f.evidence.field).toMatch(/percentile among holding midfielders$/);
  });

  it('words a rated position of the team card as a rating', async () => {
    const { facts } = await cardText('team', 10, 'weak_positions');
    const back = facts.find((f) => f.evidence.field.includes('Centre-back average rating'));
    expect(back).toMatchObject({ value: 20, unit: 'rating out of 100' });
  });
});

describe('a chat turn about ratings', () => {
  /** A writer's draft, made from the evidence it was shown, one entry per lookup. */
  type Draft = (evidence: any[]) => string;

  /** The model reads field names as words; the drafts below read them as the tools name them. */
  const keyed = (_: string, value: unknown) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k.replaceAll(' ', '_'), v]))
      : value;

  /** A model that makes these calls, then writes the drafts in turn. */
  function scripted(calls: Array<[string, object]>, drafts: Draft[]) {
    const writes: string[] = [];
    let lookups = 0;
    const llm = {
      availability: () => ({ available: true, reason: null, code: 'ok' }),
      complete: async (req: { tools?: unknown; messages: Array<{ content: string }> }) => {
        const reply = (content: string | null, toolCalls: unknown[] = []) => ({
          content,
          toolCalls,
          usage: null,
          finishReason: 'stop',
          requestedModel: 'test',
        });
        if (req.tools) {
          lookups += 1;
          if (lookups > 1) return reply('DONE HARD');
          return reply(
            null,
            calls.map(([name, args], i) => ({
              id: `c${i}`,
              name,
              arguments: JSON.stringify(args),
            })),
          );
        }
        const shown = req.messages[1]!.content;
        writes.push(shown);
        const evidence = shown
          .split('\n')
          .filter((l) => l.startsWith('{"result"'))
          .map((l) => JSON.parse(l, keyed).data);
        const draft = drafts[writes.length - 1] ?? drafts.at(-1)!;
        return reply(draft(evidence));
      },
    } as unknown as ChatLlm;
    return { llm, writes };
  }

  async function chat(question: string, calls: Array<[string, object]>, ...drafts: Draft[]) {
    const { llm, writes } = scripted(calls, drafts);
    const result = await app
      .get(AgentService, { strict: false })
      .withLoopDeps((deps) =>
        runChat({ ...deps, llm, messages: [{ role: 'user', content: question }] }),
      );
    return { result, writes };
  }

  /** The citation that follows these words in an evidence string. */
  const cite = (text: string, before: RegExp): string =>
    new RegExp(`${before.source} \\[(f\\d+)\\]`).exec(text)![1]!;

  const reportOf = (name: string): [string, object] => ['player_report', { name }];

  /** The wrong draft is sent back and the right one is shown; the right one passes at once. */
  async function corrected(
    question: string,
    calls: Array<[string, object]>,
    wrong: Draft,
    right: Draft,
  ) {
    const first = await chat(question, calls, right);
    expect(first.result).toMatchObject({ source: 'ai' });
    expect(first.writes).toHaveLength(1);
    const second = await chat(question, calls, wrong, right);
    expect(second.writes).toHaveLength(2);
    expect(second.result.text).toBe(first.result.text);
    return first;
  }

  it('about a centre-back', async () => {
    const { result } = await corrected(
      'How is Cole Stopper playing?',
      [reportOf('Cole Stopper')],
      (e) =>
        `**Cole Stopper sits at the 80 [${cite(e[0].position_rating.rating, /100/)}] percentile.**`,
      (e) =>
        `**Cole Stopper is rated ${e[0].position_rating.rating}.**\n- Cole Stopper ranks ${e[0].position_rating.rank}.`,
    );
    expect(result.text).toContain('80 out of 100');
    expect(result.text).toContain('1st of 3 centre-backs');
    expect(result.caveats[0]).toBe(RATING_LIMITS);
  });

  it('about a 6, whose percentile must name the pool', async () => {
    const tackles = (e: any[]) => e[0].metric_groups.defending.tackles_won as string;
    const id = (e: any[]) => cite(tackles(e), /among holding midfielders/);
    await corrected(
      'How does Six One tackle?',
      [reportOf('Six One')],
      (e) => `**At tackling, Six One is in the 70th percentile [${id(e)}].**`,
      (e) =>
        `**At tackling, Six One is in the 70th percentile among holding midfielders [${id(e)}].**`,
    );
  });

  it('about an 8, who is highest rated and not best', async () => {
    const line = (word: string) => (e: any[]) =>
      `**Eight One is the ${word} midfielder in the league, ${e[0].position_rating.rank}.**`;
    await corrected(
      'Is Eight One any good?',
      [reportOf('Eight One')],
      line('best box-to-box'),
      line('highest rated box-to-box'),
    );
  });

  it('about a player between roles', async () => {
    const right: Draft = (e) =>
      `**Mixed Mo is between roles, rated ${e[0].position_rating.rating} as a 6.**\n- As an 8 they would rank ${e[0].position_rating.other_group.rank}.`;
    const { result } = await corrected(
      'What is Mixed Mo?',
      [reportOf('Mixed Mo')],
      (e) => `**ScoutLens has found Mixed Mo, rated ${e[0].position_rating.rating}.**`,
      right,
    );
    expect(result.text).toContain('would rank 3rd of 4');
    expect(result.caveats[0]).toBe(RATING_LIMITS);
    expect(result.caveats.join()).not.toContain('different jobs');
  });

  const sixAndEight = [reportOf('Six One'), reportOf('Eight One')];
  const percent: Draft = (e) =>
    `**Six One is rated 90% [${cite(e[0].position_rating.rating, /100/)}].**`;

  it('about a 6 against an 8, adding the two notes itself', async () => {
    const { result, writes } = await corrected(
      'Compare Six One and Eight One',
      sixAndEight,
      percent,
      (e) =>
        `**Six One is rated ${e[0].position_rating.rating} and Eight One ${e[1].position_rating.rating}.**`,
    );
    const jobs =
      'Six One plays as a holding midfielder (6); Eight One plays as a box-to-box player or playmaker (8). They do different jobs, so read the figures with that in mind.';
    expect(writes[0]).toContain(jobs);
    expect(result.caveats).toEqual([jobs, RATING_LIMITS]);
    expect(result.cards[0]?.rows).toEqual(
      expect.arrayContaining([
        { measure: 'Rating', c0: '90', c1: '85' },
        { measure: 'Rating rank', c0: '1st of 4', c1: '1st of 3' },
      ]),
    );
  });

  it('gives the computed answer both notes when no draft holds up', async () => {
    const { result } = await chat('Compare Six One and Eight One', sixAndEight, percent);
    expect(result.source).toBe('deterministic');
    expect(result.text).toContain('Rated 90 out of 100, 1st of 4 holding midfielders.');
    expect(result.caveats[0]).toContain('They do different jobs');
    expect(result.caveats[1]).toBe(RATING_LIMITS);
  });

  it('about the best 6s', async () => {
    const rating = (e: any[]) => e[0].players[0].position_rating.rating as string;
    const { result } = await corrected(
      'Who are the best rated holding midfielders?',
      [['rank_players', { midfield: 'six', order_by: 'position_rating' }]],
      (e) => `**Six One is rated ${rating(e)}, and these ratings find better players.**`,
      (e) => `**Six One is the highest rated holding midfielder, ${rating(e)}.**`,
    );
    expect(result.cards[0]?.rows[0]).toMatchObject({ rank: '1', rating: '90' });
  });

  it("about a team's weakest position", async () => {
    const weakest = (e: any[]) =>
      e[0].position_strength_best_first.find((p: any) => p.position === 'central midfielder')
        .rating as string;
    await corrected(
      'Where is Team 10 weakest?',
      [['team_report', { name: 'Team 10' }]],
      (e) =>
        `**The weakest position is central midfield, in the 15th percentile [${cite(weakest(e), /100/)}].**`,
      (e) => `**The weakest position is central midfield, rated ${weakest(e)}.**`,
    );
  });

  it('about a player with no rating', async () => {
    const needed = (e: any[]) => e[0].position_rating.minutes_needed as string;
    const { result } = await corrected(
      'What is the rating of Short Season?',
      [reportOf('Short Season')],
      (e) =>
        `**Short Season is rated ${WIDE} [${cite(e[0].metric_groups.defending.tackles_won, /percentile/)}].**`,
      (e) =>
        `**Short Season has no rating, which needs ${needed(e).split(' ')[0]} [${cite(needed(e), /900/)}] minutes.**`,
    );
    expect(result.caveats).not.toContain(RATING_LIMITS);
  });
});
