/**
 * The league order on one team measure, for `rank_teams`.
 *
 * Design position: where the build stored a league rank it is the rank shown, so the chat and the
 * team pages agree; the rest are ranked here from the same columns, level teams sharing a place.
 */
import type { Db } from '../../../data/duckdb.service';
import { gdBridge } from '../../../teams/gd-bridge';
import { rankBand, SET_PIECE_WORDS, Entities, figure, type DataOutcome } from './figures';
import { direction } from './team-report.query';
import { resolveComp } from './resolve';

interface Row {
  team_id: number;
  name: string;
  matches: number;
  pts: number;
  gf: number;
  ga: number;
  own_goals_for: number;
  own_goals_against: number;
  xg_for: number | null;
  xg_against: number | null;
  xpts: number | null;
  ppda: number | null;
  field_tilt: number | null;
  directness: number | null;
  npxg_per_shot: number | null;
  high_turnovers: number;
  league_rank_xg_for: number | null;
  league_rank_xg_against: number | null;
  league_rank_xpts: number | null;
  league_rank_ppda: number | null;
  league_rank_field_tilt: number | null;
  league_rank_directness: number | null;
  league_rank_npxg_per_shot: number | null;
  league_rank_high_turnovers: number | null;
  sp_for_xg: number | null;
  sp_for_goals: number | null;
  sp_for_shots: number | null;
  sp_for_rank: number | null;
  sp_against_xg: number | null;
  sp_against_goals: number | null;
  sp_against_shots: number | null;
  sp_against_rank: number | null;
}

interface Measure {
  label: string;
  unit: string;
  value: (r: Row) => number | null;
  /** Fewer is better, so the lowest value ranks first. */
  lower?: boolean;
  stored?: (r: Row) => number | null;
  driver?: boolean;
  note?: string;
}

const bridge = (r: Row) =>
  r.xg_for === null || r.xg_against === null
    ? null
    : gdBridge({
        gf: r.gf,
        ga: r.ga,
        ownGoalsFor: r.own_goals_for,
        ownGoalsAgainst: r.own_goals_against,
        xgFor: r.xg_for,
        xgAgainst: r.xg_against,
      });

const MEASURES: Record<string, Measure> = {
  points: { label: 'points', unit: 'points', value: (r) => r.pts },
  expected_points: {
    label: 'expected points',
    unit: 'points',
    value: (r) => r.xpts,
    stored: (r) => r.league_rank_xpts,
  },
  points_minus_expected: {
    label: 'points minus expected points',
    unit: 'points',
    value: (r) => (r.xpts === null ? null : r.pts - r.xpts),
    note: 'plus = more points than the chances suggested',
  },
  goals_for: { label: 'goals scored', unit: 'goals', value: (r) => r.gf },
  goals_against: { label: 'goals conceded', unit: 'goals', value: (r) => r.ga, lower: true },
  xg_for: {
    label: 'xG created',
    unit: 'xG',
    value: (r) => r.xg_for,
    stored: (r) => r.league_rank_xg_for,
  },
  xg_against: {
    label: 'xG conceded',
    unit: 'xG',
    value: (r) => r.xg_against,
    lower: true,
    stored: (r) => r.league_rank_xg_against,
  },
  finishing: {
    label: 'goals from their own finishing',
    unit: 'goals',
    value: (r) => bridge(r)?.finishing ?? null,
    driver: true,
    note: 'plus = in their favour',
  },
  goalkeeping_and_opponent_finishing: {
    label: 'goals from goalkeeping and opponent finishing',
    unit: 'goals',
    value: (r) => bridge(r)?.goalkeepingAndOppositionFinishing ?? null,
    driver: true,
    note: 'plus = in their favour',
  },
  ppda: {
    label: 'PPDA',
    unit: 'passes per action',
    value: (r) => r.ppda,
    lower: true,
    stored: (r) => r.league_rank_ppda,
    note: 'lower = presses more',
  },
  field_tilt: {
    label: 'field tilt',
    unit: '%',
    value: (r) => (r.field_tilt === null ? null : r.field_tilt * 100),
    stored: (r) => r.league_rank_field_tilt,
  },
  directness: {
    label: 'directness',
    unit: 'ratio',
    value: (r) => r.directness,
    stored: (r) => r.league_rank_directness,
    note: 'rank 1 = most direct, which is neither good nor bad',
  },
  chance_quality: {
    label: 'xG per shot',
    unit: 'xG',
    value: (r) => r.npxg_per_shot,
    stored: (r) => r.league_rank_npxg_per_shot,
  },
  high_turnovers: {
    label: 'high turnovers per match',
    unit: 'per match',
    value: (r) => (r.matches > 0 ? r.high_turnovers / r.matches : null),
    stored: (r) => r.league_rank_high_turnovers,
  },
  set_piece_xg_for: {
    label: 'set piece xG created',
    unit: 'xG',
    value: (r) => r.sp_for_xg,
    stored: (r) => r.sp_for_rank,
  },
  set_piece_xg_against: {
    label: 'set piece xG conceded',
    unit: 'xG',
    value: (r) => r.sp_against_xg,
    lower: true,
    stored: (r) => r.sp_against_rank,
  },
};

/** How a team plays, where 1st is not better than 10th. */
const STYLE = new Set(['ppda', 'field_tilt', 'directness', 'high_turnovers']);

export const TEAM_MEASURES = Object.keys(MEASURES) as [string, ...string[]];
export const RANK_TEAMS_DEFAULT_LIMIT = 5;
export const RANK_TEAMS_MAX_LIMIT = 8;
const WORST_SHOWN = 2;

export interface RankTeamsArgs {
  measure: string;
  limit?: number | undefined;
  comp?: string | undefined;
}

export async function rankTeams(db: Db, args: RankTeamsArgs): Promise<DataOutcome> {
  const m = MEASURES[args.measure] as Measure;
  const comp = await resolveComp(db, args.comp);
  const rows = await db.all<Row>(
    `SELECT s.team_id::INTEGER AS team_id, t.name, s.matches::INTEGER AS matches,
            s.pts::INTEGER AS pts, s.gf::INTEGER AS gf, s.ga::INTEGER AS ga,
            s.own_goals_for::INTEGER AS own_goals_for,
            s.own_goals_against::INTEGER AS own_goals_against,
            s.xg_for, s.xg_against, s.xpts, s.ppda, s.field_tilt, s.directness, s.npxg_per_shot,
            s.high_turnovers::INTEGER AS high_turnovers,
            s.league_rank_xg_for::INTEGER AS league_rank_xg_for,
            s.league_rank_xg_against::INTEGER AS league_rank_xg_against,
            s.league_rank_xpts::INTEGER AS league_rank_xpts,
            s.league_rank_ppda::INTEGER AS league_rank_ppda,
            s.league_rank_field_tilt::INTEGER AS league_rank_field_tilt,
            s.league_rank_directness::INTEGER AS league_rank_directness,
            s.league_rank_npxg_per_shot::INTEGER AS league_rank_npxg_per_shot,
            s.league_rank_high_turnovers::INTEGER AS league_rank_high_turnovers,
            f.xg AS sp_for_xg, f.goals::INTEGER AS sp_for_goals, f.shots::INTEGER AS sp_for_shots,
            f.rank_xg::INTEGER AS sp_for_rank,
            a.xg AS sp_against_xg, a.goals::INTEGER AS sp_against_goals,
            a.shots::INTEGER AS sp_against_shots, a.rank_xg::INTEGER AS sp_against_rank
     FROM team_season s
     JOIN teams t ON t.team_id = s.team_id AND t.comp_season = s.comp_season
     LEFT JOIN team_set_piece f ON f.team_id = s.team_id AND f.comp_season = s.comp_season
       AND f.origin = 'set_pieces' AND f.side = 'for'
     LEFT JOIN team_set_piece a ON a.team_id = s.team_id AND a.comp_season = s.comp_season
       AND a.origin = 'set_pieces' AND a.side = 'against'
     WHERE s.comp_season = ?`,
    [comp],
  );
  const sign = m.lower ? -1 : 1;
  const valued = rows.flatMap((r) => {
    const value = m.value(r);
    return value === null ? [] : [{ r, value }];
  });
  const ordered = valued
    .map((x) => ({
      ...x,
      rank: m.stored?.(x.r) ?? 1 + valued.filter((o) => sign * o.value > sign * x.value).length,
    }))
    .sort((a, b) => a.rank - b.rank || a.r.name.localeCompare(b.r.name));

  const entities = new Entities();
  const line = ({ r, value, rank }: (typeof ordered)[number]) => {
    const team = entities.team(r.team_id, r.name) as string;
    const own = (v: number | null, label: string, unit: string) =>
      figure(v, `${team} ${label}`, unit);
    const side = args.measure.endsWith('against') ? 'against' : 'for';
    const did = SET_PIECE_WORDS[side];
    return {
      rank: figure(rank, `${team} ${m.label}, league rank of ${ordered.length}`, 'rank', {
        band: STYLE.has(args.measure) ? null : rankBand(rank, ordered.length),
      }),
      team,
      value: figure(value, `${team} ${m.label}`, m.unit, { driver: m.driver ?? false }),
      ...(m.driver ? { direction: direction(value) } : {}),
      ...(args.measure === 'xg_against' || args.measure === 'goals_against'
        ? {
            goals_against: own(r.ga, 'goals conceded', 'goals'),
            xg_against: own(r.xg_against, 'xG conceded', 'xG'),
          }
        : {}),
      ...(args.measure.startsWith('set_piece')
        ? {
            set_piece_goals: own(
              side === 'for' ? r.sp_for_goals : r.sp_against_goals,
              `set piece goals ${did.goals}`,
              'goals',
            ),
            set_piece_shots: own(
              side === 'for' ? r.sp_for_shots : r.sp_against_shots,
              `set piece shots ${did.shots}`,
              'shots',
            ),
          }
        : {}),
    };
  };

  const limit = Math.min(args.limit ?? RANK_TEAMS_DEFAULT_LIMIT, RANK_TEAMS_MAX_LIMIT);
  const top = ordered.slice(0, limit);
  const worst = ordered.slice(Math.max(limit, ordered.length - WORST_SHOWN));
  return {
    title: `Teams ranked on ${m.label}`,
    data: {
      measure: m.label,
      ...(m.note ? { note: m.note } : {}),
      best_first: top.map(line),
      ...(worst.length > 0 ? { worst: worst.map(line) } : {}),
    },
    entities: entities.all(),
    caveats: [],
  };
}
