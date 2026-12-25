import { MatchWindow, type PositionGroupId, type RatingGroupId } from '@scoutlens/shared';
import { describe, expect, it } from 'vitest';
import { buildDashboard } from '../cards/build-dashboard';
import { TEAM_BUILDERS } from './builders';
import {
  type PositionRow,
  type SetPieceTotalRow,
  type TargetPoolRow,
  type TargetRow,
  type TargetRule,
  type TeamCtx,
  type TeamMatchRow,
  type TeamSeasonRow,
} from './context';
import { bridgeTotal, gdBridge } from './gd-bridge';
import { buildHeroKpis, buildPointsLeft, buildTeamPressing, buildTeamStyle } from './season-cards';
import { buildSetPieces } from './set-pieces';
import { buildWeakPositions, scorePositions, statusOf, takeTurns } from './weak-positions';
import { buildXptsByMatch } from './xpts-by-match';

const SEASON: TeamSeasonRow = {
  team_id: 7,
  comp_season: '1_1',
  matches: 38,
  pts: 60,
  gf: 70,
  ga: 40,
  own_goals_for: 2,
  own_goals_against: 1,
  xg_for: 62.5,
  xg_against: 41.25,
  xpts: 66.5,
  xpts_poisson: 65,
  ppda: 9.5,
  field_tilt: 0.58,
  directness: 0.31,
  npxg_per_shot: 0.11,
  xt_for: 30,
  league_rank_pts: 4,
  league_rank_xg_for: 1,
  league_rank_xg_against: 10,
  league_rank_ppda: 2,
  league_rank_xpts: 3,
  league_rank_field_tilt: 11,
  league_rank_directness: 20,
  league_rank_npxg_per_shot: 6,
  league_rank_xt_for: 5,
  high_turnovers: 95,
  high_turnover_shots: 19,
  league_rank_high_turnovers: 3,
  league_rank_high_turnover_shots: 7,
};

function matches(n: number, xpts = 1.5, pts = 1): TeamMatchRow[] {
  return Array.from({ length: n }, (_, i) => ({
    match_id: String(100 + i),
    number: i + 1,
    date: `2016-01-${String(i + 1).padStart(2, '0')}`,
    opponent_id: 8,
    opponent: 'Opp',
    home: i % 2 === 0,
    gf: 1,
    ga: 1,
    xg_for: 1.2,
    xg_against: 1,
    pts,
    xpts,
  }));
}

/** Every side and type of a team, ranked for corners and the subtotal only, as the pipeline writes them. */
function setPieceRows(over: Partial<SetPieceTotalRow> = {}): SetPieceTotalRow[] {
  const origins = [
    'open_play',
    'corner',
    'free_kick',
    'direct_free_kick',
    'long_throw',
    'penalty',
    'set_pieces',
  ];
  return (['against', 'for'] as const).flatMap((side) =>
    origins.map((origin) => {
      const ranked = origin === 'corner' || origin === 'set_pieces';
      return {
        side,
        origin,
        restarts: origin === 'open_play' || origin === 'penalty' ? null : 100,
        shots: 40,
        goals: 6,
        xg: 4.5,
        goals_lo: 2,
        goals_hi: 8,
        rank_shots: ranked ? 4 : null,
        rank_shots_lo: ranked ? 1 : null,
        rank_shots_hi: ranked ? 9 : null,
        rank_xg: ranked ? 2 : null,
        rank_xg_lo: ranked ? 2 : null,
        rank_xg_hi: ranked ? 8 : null,
        ...over,
      };
    }),
  );
}

function ctx(
  over: Partial<{
    season: TeamSeasonRow;
    n: number;
    matches: TeamMatchRow[];
    positions: PositionRow[];
    sp: [number, number];
    totals: SetPieceTotalRow[];
    targets: Partial<Record<PositionGroupId, TargetRow[]>>;
    targetRule: TargetRule;
    pool: Partial<Record<PositionGroupId, TargetPoolRow[]>>;
    ratingPools: Partial<Record<RatingGroupId, number>>;
    rated: Partial<Record<RatingGroupId, TargetRow[]>>;
  }> = {},
): TeamCtx {
  const memo = new Map<string, Promise<unknown>>();
  return {
    teamId: 7,
    name: 'Team Seven',
    compSeason: '1_1',
    season: async () => over.season ?? SEASON,
    leagueSize: async () => over.n ?? 20,
    matches: async () => over.matches ?? matches(38),
    positions: async () => over.positions ?? [],
    setPiece: async () => ({ set_piece_xg: over.sp?.[0] ?? 0, total_xg: over.sp?.[1] ?? 0 }),
    setPieceTotals: async () => over.totals ?? setPieceRows(),
    targets: async (group, limit) => (over.targets?.[group] ?? []).slice(0, limit),
    targetRule: over.targetRule ?? 'all_round',
    targetPool: async (group) => over.pool?.[group] ?? [],
    ratingPools: async () => over.ratingPools ?? {},
    ratingTargets: async (group, limit) => (over.rated?.[group] ?? []).slice(0, limit),
    memo: (k, make) => {
      if (!memo.has(k)) memo.set(k, make());
      return memo.get(k) as Promise<never>;
    },
  };
}

describe('gdBridge', () => {
  it('closes exactly: the four bars sum to the goal difference', () => {
    for (const [gf, ga, ogf, oga, xf, xa] of [
      [70, 40, 2, 1, 62.5, 41.25],
      [30, 55, 0, 4, 38.1, 52.9],
      [0, 0, 0, 0, 0, 0],
      [12, 12, 3, 3, 9.87, 10.01],
    ] as const) {
      const b = gdBridge({
        gf,
        ga,
        ownGoalsFor: ogf,
        ownGoalsAgainst: oga,
        xgFor: xf,
        xgAgainst: xa,
      });
      expect(Math.abs(bridgeTotal(b) - b.goalDifference)).toBeLessThan(1e-9);
    }
  });

  it('separates finishing from own goals', () => {
    const b = gdBridge({
      gf: 70,
      ga: 40,
      ownGoalsFor: 2,
      ownGoalsAgainst: 1,
      xgFor: 62.5,
      xgAgainst: 41.25,
    });
    expect(b.finishing).toBeCloseTo(5.5, 9);
    expect(b.goalkeepingAndOppositionFinishing).toBeCloseTo(41.25 - 39, 9);
    expect(b.ownGoals).toBe(1);
    expect(b.xgDifference).toBeCloseTo(21.25, 9);
  });
});

describe('team cards', () => {
  it('points_left: xPts minus Pts, signed and worded by direction', async () => {
    const left = (await buildPointsLeft(ctx())).toCard();
    expect(left.kpis[0]).toMatchObject({
      value: 6.5,
      direction: 'left_on_table',
      label: 'Points left on the table',
      of: 20,
    });
    const ahead = (await buildPointsLeft(ctx({ season: { ...SEASON, pts: 80 } }))).toCard();
    expect(ahead.kpis[0]).toMatchObject({
      direction: 'ahead_of_expectation',
      label: 'Points above expectation',
    });
    expect(ahead.insight).toContain('more than the chances justify');
  });

  it('hero_kpis: picks the three most extreme ranks, directness neutral', async () => {
    const card = (await buildHeroKpis(ctx())).toCard();
    // ranks vs middle 10.5: xg_for 1 (9.5), ppda 2 (8.5), pts 4 (6.5), xpts 3 (7.5), field_tilt 11 (0.5)
    expect(card.kpis.map((k) => k['id'])).toEqual(['xg_for', 'ppda', 'xpts']);
    expect(card.kpis[0]).toMatchObject({ rank: 1, of: 20, tone: 'positive', end: 'top' });
  });

  it('hero_kpis: empty with a reason when there is no rank', async () => {
    const empty = (await buildHeroKpis(ctx({ n: 1 }))).toCard();
    expect(empty.has_data).toBe(false);
    expect(empty.empty_reason).toMatch(/at least two/);
  });

  it('team_style: bars from rank, neutral directness caveated, set-piece share as a kpi', async () => {
    const card = (await buildTeamStyle(ctx({ sp: [30, 80] }))).toCard();
    const byId = Object.fromEntries(card.rows.map((r) => [r['metric_id'] as string, r]));
    expect(byId['ppda']!['percentile']).toBeCloseTo((100 * 18) / 19, 9);
    expect(byId['directness']!['neutral']).toBe(true);
    expect(card.kpis[0]).toMatchObject({ id: 'set_piece_xg_share', value: 0.375 });
    expect(card.kpis[0]!['hint']).toBe(
      'Counts the whole possession, from anywhere on the pitch, when it is labelled From Corner or From Free Kick. The Set pieces card counts only shots soon after the restart.',
    );
    expect(card.caveats.join(' ')).toMatch(/Directness has no better direction/);
  });

  it('team_style: a missing rank is listed, not zeroed', async () => {
    const card = (
      await buildTeamStyle(ctx({ season: { ...SEASON, ppda: null, league_rank_ppda: null } }))
    ).toCard();
    expect(card.rows.find((r) => r['metric_id'] === 'ppda')).toMatchObject({
      percentile: null,
      display: 'Not available',
    });
    expect(card.caveats.join(' ')).toContain('Pressing (PPDA)');
  });

  it('team_pressing: PPDA beside high turnovers per match, with the share that ended in a shot', async () => {
    const card = (await buildTeamPressing(ctx())).toCard();
    expect(card.rows.map((r) => [r['metric_id'], r['value'], r['rank']])).toEqual([
      ['ppda', 9.5, 2],
      ['high_turnovers', 2.5, 3],
      ['high_turnover_shots', 0.5, 7],
    ]);
    expect(card.kpis[0]).toMatchObject({ id: 'high_turnover_shot_share', value: 0.2 });
    expect(card.insight).toMatch(
      /within 40 m of goal 2\.5 times a match \(3rd of 20\), and 20% of those/,
    );
  });

  it('team_pressing: says so when the team never won the ball high', async () => {
    const season = { ...SEASON, high_turnovers: 0, high_turnover_shots: 0 };
    const card = (await buildTeamPressing(ctx({ season }))).toCard();
    expect(card.kpis).toEqual([]);
    expect(card.insight).toMatch(/never won the ball within 40 m of goal/);
  });
});

describe('set_pieces card', () => {
  it('has a row per side and type in reading order, and the subtotals apart as kpis', async () => {
    const card = (await buildSetPieces(ctx())).toCard();
    const types = [
      'Corners',
      'Free kicks',
      'Direct free kicks',
      'Long throws',
      'Penalties',
      'Open play',
    ];
    expect(card.rows.map((r) => [r['side'], r['label']])).toEqual([
      ...types.map((t) => ['for', t]),
      ...types.map((t) => ['against', t]),
    ]);
    expect(card.kpis.map((k) => [k['id'], k['origin']])).toEqual([
      ['set_pieces_for', 'set_pieces'],
      ['set_pieces_against', 'set_pieces'],
    ]);
    expect(card.kpis[0]).toMatchObject({
      shots: 40,
      goals: 6,
      xg: 4.5,
      goals_lo: 2,
      goals_hi: 8,
      rank_xg: 2,
      rank_xg_lo: 2,
      rank_xg_hi: 8,
      of: 20,
      matches: 38,
    });
    expect(card.meta['own_goals']).toEqual({ for: 2, against: 1 });
    expect(card.insight).toBe(
      'Team Seven made the 2nd most set-piece xG in the league (likely 2nd to 8th).',
    );
    expect(card.caveats).toEqual([]);
  });

  it('writes one rank for a range of one, and "the most" for first', async () => {
    const totals = setPieceRows({ rank_xg: 1, rank_xg_lo: 1, rank_xg_hi: 1 });
    const card = (await buildSetPieces(ctx({ totals }))).toCard();
    expect(card.insight).toBe('Team Seven made the most set-piece xG in the league (likely 1st).');
  });

  it('shows no rank with fewer than two teams', async () => {
    const card = (await buildSetPieces(ctx({ n: 1 }))).toCard();
    for (const item of [...card.rows, ...card.kpis]) {
      expect(item).toMatchObject({ rank_xg: null, rank_shots: null, rank_xg_lo: null });
    }
    expect(card.insight).toBe('Team Seven scored 6 goals from 40 set-piece shots.');
    expect(card.caveats.join(' ')).toMatch(/at least two teams/);
  });

  it('ranks shots when there is no xG, and says why there is none', async () => {
    const totals = setPieceRows({
      xg: null,
      goals_lo: null,
      goals_hi: null,
      rank_xg: null,
      rank_xg_lo: null,
      rank_xg_hi: null,
    });
    const card = (await buildSetPieces(ctx({ totals }))).toCard();
    expect(card.insight).toBe(
      'Team Seven took the 4th most set-piece shots in the league (likely 1st to 9th).',
    );
    expect(card.caveats.join(' ')).toMatch(/xG model was not applied/);
  });

  it('gives no rank to a team without a set-piece shot', async () => {
    const totals = setPieceRows({ shots: 0, goals: 0, xg: 0 });
    const card = (await buildSetPieces(ctx({ totals }))).toCard();
    expect(card.insight).toBe('Team Seven had no set-piece shots.');
  });

  it('is empty with a reason when the source records no restart types', async () => {
    const totals = setPieceRows({ restarts: 0, shots: 0, goals: 0, xg: 0 });
    const card = (await buildSetPieces(ctx({ totals }))).toCard();
    expect(card.has_data).toBe(false);
    expect(card.empty_reason).toMatch(/records no corners, free kicks or long throws/);
  });

  it('is empty with a reason when the team has no matches', async () => {
    const card = (await buildSetPieces(ctx({ season: { ...SEASON, matches: 0 } }))).toCard();
    expect(card.empty_reason).toMatch(/no matches/);
  });
});

describe('weak positions', () => {
  it('cuts weak and strong by the configured thirds', () => {
    expect(statusOf(33)).toBe('weak');
    expect(statusOf(34)).toBe('typical');
    expect(statusOf(67)).toBe('strong');
  });

  it('scores weakest first and keeps groups without a percentile apart', () => {
    const { scored, unscored } = scorePositions([
      { position_group: 'ST', weighted_percentile: 80, minutes: 2000 },
      { position_group: 'CB', weighted_percentile: 12, minutes: 3000 },
      { position_group: 'GK', weighted_percentile: null, minutes: 100 },
      { position_group: 'FB', weighted_percentile: 55, minutes: 2500 },
    ]);
    expect(scored.map((r) => [r.position_group, r.status])).toEqual([
      ['CB', 'weak'],
      ['FB', 'typical'],
      ['ST', 'strong'],
    ]);
    expect(scored[0]!.search).toEqual({ pos: 'CB' });
    expect(unscored.map((r) => r.position_group)).toEqual(['GK']);
  });
});

describe('weak positions targets', () => {
  const target = (id: number, name: string, pct: number): TargetRow => ({
    player_id: id,
    name,
    team: 'Rovers',
    weighted_percentile: pct,
    minutes: 2000,
    role_label: null,
  });

  const sixes = [target(61, 'Six One', 90), target(62, 'Six Two', 80), target(63, 'Six Three', 70)];
  const eights = [target(81, 'Eight One', 88), target(82, 'Eight Two', 78)];
  const names = (list: unknown) => (list as TargetRow[]).map((t) => t.name);

  it('takes turns between two lists and names nobody twice', () => {
    expect(names(takeTurns([sixes, eights], 3))).toEqual(['Six One', 'Eight One', 'Six Two']);
    // The same player leads both lists, and one list runs out before the other.
    expect(names(takeTurns([sixes, [sixes[0]!]], 3))).toEqual(['Six One', 'Six Two', 'Six Three']);
    expect(takeTurns([[], []], 3)).toEqual([]);
  });

  it('orders rated centre-backs by rating and gives midfield a 6 list and an 8 list', async () => {
    const positions: PositionRow[] = [
      { position_group: 'CB', weighted_percentile: 10, minutes: 3000 },
      { position_group: 'DM_CM', weighted_percentile: 20, minutes: 3000 },
    ];
    const card = (
      await buildWeakPositions(
        ctx({
          positions,
          targets: { CB: [target(1, 'Equal Average', 99)] },
          ratingPools: { CB: 62, MID6: 36, MID8: 31 },
          rated: { CB: [target(2, 'Best Rated', 75)], MID6: sixes, MID8: eights },
        }),
      )
    ).toCard();
    expect(card.insight).toBe('Weakest: Centre-back (rating 10), Midfield (rating 20).');
    const [cb, mid] = card.rows as Record<string, unknown>[];
    expect(names(cb!['targets'])).toEqual(['Best Rated']);
    expect(cb!['rating_lists']).toBeUndefined();
    expect(names(mid!['targets'])).toEqual(['Six One', 'Eight One', 'Six Two']);
    const lists = mid!['rating_lists'] as { label: string; players: TargetRow[] }[];
    expect(lists.map((l) => [l.label, names(l.players)])).toEqual([
      ['Holding midfielder (6)', ['Six One', 'Six Two', 'Six Three']],
      ['Box-to-box or playmaker (8)', ['Eight One', 'Eight Two']],
    ]);
    expect(mid!['pool_label']).toBe(
      '36 holding midfielders and 31 box-to-box or playmaker midfielders',
    );
    expect(card.caveats.join(' ')).toContain('against 62 centre-backs');
  });

  it('keeps the equal average and says nothing of ratings where the build rated nobody', async () => {
    const card = (
      await buildWeakPositions(
        ctx({
          positions: [{ position_group: 'CB', weighted_percentile: 10, minutes: 3000 }],
          targets: { CB: [target(1, 'Equal Average', 99)] },
        }),
      )
    ).toCard();
    expect(names(card.rows[0]!['targets'])).toEqual(['Equal Average']);
    expect(card.rows[0]!['pool_label']).toBeUndefined();
    expect(card.subtitle).not.toContain('rating');
  });

  it('attaches the context targets to weak groups only, capped at the tunable', async () => {
    const positions: PositionRow[] = [
      { position_group: 'CB', weighted_percentile: 10, minutes: 3000 },
      { position_group: 'ST', weighted_percentile: 90, minutes: 2000 },
    ];
    const four = [1, 2, 3, 4].map((i) => target(i, `P${i}`, 90 - i));
    const card = (
      await buildWeakPositions(ctx({ positions, targets: { CB: four, ST: four } }))
    ).toCard();
    const cb = card.rows.find((r) => r['position_group'] === 'CB')!;
    const st = card.rows.find((r) => r['position_group'] === 'ST')!;
    expect((cb['targets'] as TargetRow[]).map((t) => t.name)).toEqual(['P1', 'P2', 'P3']);
    expect(st['targets']).toBeUndefined();
  });

  const invented = (
    id: number,
    name: string,
    percentiles: Record<string, number>,
  ): TargetPoolRow => ({
    player_id: id,
    name,
    team: 'Rovers',
    minutes: 2000,
    role_label: null,
    percentiles,
  });

  /** A finisher for the Poacher type, a maker for the Creative striker type. */
  const strikers = [
    invented(1, 'Finn Sharp', { np_goals: 90, npxg: 90, box_touches: 90, np_shots: 90, xa: 20 }),
    invented(2, 'May Cole', { xa: 80, key_passes: 80, npxg: 60, passes_into_box: 80 }),
  ];

  const weakStriker: PositionRow[] = [
    { position_group: 'ST', weighted_percentile: 10, minutes: 3000 },
  ];

  async function strikerRow(over: Parameters<typeof ctx>[0]) {
    const card = (
      await buildWeakPositions(ctx({ positions: weakStriker, pool: { ST: strikers }, ...over }))
    ).toCard();
    return card.rows[0] as {
      targets: TargetRow[];
      types: {
        id: string;
        players: TargetRow[];
        empty_reason: string | null;
        search: { profile: string; weights: string; min: string | null; minMinutes: number };
      }[];
    };
  }

  it("lists each type's players with the search that ranks them the same way", async () => {
    const equal = [target(9, 'Equal Average', 70)];
    const row = await strikerRow({ targets: { ST: equal } });
    expect(row.targets).toEqual(equal);
    expect(row.types.map((t) => t.id)).toEqual(['poacher', 'pressing-forward', 'creative-striker']);
    const [poacher, pressing, creative] = row.types;
    expect(poacher!.players.map((p) => p.name)).toEqual(['Finn Sharp']);
    expect(poacher!.players[0]).toMatchObject({ type_label: 'Poacher', weighted_percentile: 90 });
    expect(poacher!.empty_reason).toBeNull();
    expect(poacher!.search).toEqual({
      pos: 'ST',
      profile: 'poacher',
      weights: 'np_goals:3,npxg:3,box_touches:2,np_shots:1',
      min: 'box_touches:50',
      minMinutes: 900,
    });
    expect(creative!.players.map((p) => p.name)).toEqual(['May Cole', 'Finn Sharp']);
    expect(creative!.search.min).toBeNull();
    expect(pressing!.players).toEqual([]);
    expect(pressing!.empty_reason).toContain('900 minutes');
    expect(pressing!.empty_reason).toContain('at the 60th percentile or higher');
  });

  it('puts the mix of types first when the rule is by type', async () => {
    const row = await strikerRow({ targetRule: 'by_type', targets: { ST: [target(9, 'No', 1)] } });
    expect(row.targets.map((t) => [t.name, t.type_label])).toEqual([
      ['Finn Sharp', 'Poacher'],
      ['May Cole', 'Creative striker'],
    ]);
  });

  it('says so when nobody can be suggested for a type', async () => {
    const row = await strikerRow({ pool: {} });
    expect(row.types.every((t) => t.players.length === 0)).toBe(true);
    expect(row.types[0]!.empty_reason).toContain('has ranked figures');
  });

  it('keeps the equal average for goalkeepers, who have no types', async () => {
    const card = (
      await buildWeakPositions(
        ctx({
          positions: [{ position_group: 'GK', weighted_percentile: 10, minutes: 3000 }],
          targetRule: 'by_type',
          targets: { GK: [target(1, 'Gil Keeper', 80)] },
        }),
      )
    ).toCard();
    expect(card.rows[0]!['targets']).toHaveLength(1);
    expect(card.rows[0]!['types']).toBeUndefined();
  });

  it('the actions card lists a target as evidence on the weak-position action', async () => {
    const positions: PositionRow[] = [
      { position_group: 'CB', weighted_percentile: 10, minutes: 3000 },
    ];
    const dash = await buildDashboard(
      TEAM_BUILDERS,
      ctx({ positions, targets: { CB: [target(1, 'Ana Silva', 88)] } }),
      { view: 'team' },
    );
    const action = dash.charts
      .find((c) => c.id === 'actions')!
      .rows.find((r) => r['rule'] === 'weak_position')!;
    const labels = (action['evidence'] as { label: string }[]).map((e) => e.label);
    expect(labels).toContain('Target: Ana Silva (Rovers)');
    expect(action['impact']).toBeGreaterThan(0);
  });
});

describe('xpts_by_match', () => {
  it('shows only the window, compares with the equal-length previous window, and declares the filter', async () => {
    const all = [...matches(5, 1, 0), ...matches(5, 2, 3).map((m, i) => ({ ...m, number: 6 + i }))];
    const card = (
      await buildXptsByMatch(ctx({ matches: all }), MatchWindow.resolve('last_5', 10))
    ).toCard();
    expect(card.rows).toHaveLength(5);
    expect(card.rows[0]!['number']).toBe(6);
    expect(card.kpis.map((k) => [k['id'], k['value']])).toEqual([
      ['window_points_left', -5],
      ['previous_points_left', 5],
    ]);
    expect(card.period_scope).toBe('filtered');
    expect(card.period).toMatchObject({ preset: 'last_5', matches: 5 });
  });

  it('says why there is no comparison when fewer than 2N matches were played', async () => {
    const card = (
      await buildXptsByMatch(ctx({ matches: matches(7) }), MatchWindow.resolve('last_5', 7))
    ).toCard();
    expect(card.kpis).toHaveLength(1);
    expect(card.caveats.join(' ')).toMatch(/needs at least 10 played/);
  });

  it('flags a collapse in per-match xPts', async () => {
    const all = matches(8).map((m, i) => ({ ...m, xpts: i < 4 ? 2.6 : 0.4 }));
    const card = (
      await buildXptsByMatch(ctx({ matches: all }), MatchWindow.resolve('season', 8))
    ).toCard();
    const dropoffs = card.meta['dropoffs'] as { label: string; delta: number }[];
    expect(dropoffs.map((d) => d.label)).toEqual(['#5']);
  });

  it('is empty with a reason when the team has no matches', async () => {
    const card = (await buildXptsByMatch(ctx({ matches: [] }))).toCard();
    expect(card.empty_reason).toMatch(/no matches/);
  });
});

describe('team dashboard', () => {
  it('builds every card in isolation with scope declared and actions from the cards', async () => {
    const positions: PositionRow[] = [
      { position_group: 'CB', weighted_percentile: 10, minutes: 3000 },
      { position_group: 'ST', weighted_percentile: 90, minutes: 2000 },
    ];
    const dash = await buildDashboard(TEAM_BUILDERS, ctx({ positions, sp: [45, 100] }), {
      view: 'team',
      window: MatchWindow.resolve('last_5', 38),
    });
    expect(dash.failed_charts).toEqual([]);
    expect(dash.charts.map((c) => c.id)).toEqual([
      'points_left',
      'hero_kpis',
      'gd_bridge',
      'weak_positions',
      'team_style',
      'team_pressing',
      'set_pieces',
      'xpts_by_match',
      'actions',
    ]);
    expect(dash.period_applied_to).toBe(1);
    const actions = dash.charts.find((c) => c.id === 'actions')!;
    const rules = actions.rows.map((r) => r['rule']);
    expect(rules).toEqual(
      expect.arrayContaining([
        'weak_position',
        'strong_position',
        'set_piece_reliance',
        'finishing_regression',
      ]),
    );
    expect(dash.charts.find((c) => c.id === 'gd_bridge')!.meta['closes']).toBe(true);
  });

  it('names a failing card and still renders the rest; actions then say a rule input is missing', async () => {
    const failing = {
      ...ctx(),
      positions: async () => {
        throw new Error('boom');
      },
    };
    const dash = await buildDashboard(TEAM_BUILDERS, failing, { view: 'team' });
    expect(dash.failed_charts).toEqual(['weak_positions']);
    const actions = dash.charts.find((c) => c.id === 'actions')!;
    expect(actions.caveats.join(' ')).toContain('weak_positions');
  });
});
