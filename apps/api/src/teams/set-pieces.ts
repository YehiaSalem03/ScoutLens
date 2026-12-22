/**
 * Set pieces: the team page's card, and the shots and people behind it.
 *
 * Design position: the pipeline decides which restart a shot came from and ranks the teams
 * (docs/METRICS.md); nothing is recomputed here. The card holds only totals. The shot points,
 * targets and takers have their own endpoint, because a few hundred points would slow every
 * team page and would reach the AI commentary.
 */
import { ordinal, TUNABLES } from '@scoutlens/shared';
import { CardBuilder } from '../cards/card';
import type { Db } from '../data/duckdb.service';
import type { SetPieceTotalRow, TeamCtx } from './context';
import { SET_PIECE_ORIGINS, type TeamSetPieces } from './teams.schemas';

/** The types a card row can be, in reading order; together they are all of a team's shots. */
const ROW_LABELS = {
  corner: 'Corners',
  free_kick: 'Free kicks',
  direct_free_kick: 'Direct free kicks',
  long_throw: 'Long throws',
  penalty: 'Penalties',
  open_play: 'Open play',
} as const;
const SIDES = ['for', 'against'] as const;
/** Most targets and most takers listed. */
const PEOPLE_LIMIT = 5;

const KNOWN_NAME = `COALESCE(NULLIF(trim(p.nickname), ''), p.name)`;

export async function buildSetPieces(ctx: TeamCtx): Promise<CardBuilder> {
  const s = await ctx.season();
  const n = await ctx.leagueSize();
  const window = TUNABLES.team.setPieceWindowSeconds.value;
  const base = {
    id: 'set_pieces',
    title: 'Set pieces',
    type: 'table' as const,
    subtitle: `Shots within ${window} seconds of a corner, free kick or long throw, for and against`,
  };
  if (s.matches === 0) {
    return new CardBuilder({
      ...base,
      emptyReason: 'The team has played no matches in this competition-season.',
    });
  }
  const totals = await ctx.setPieceTotals();
  // A source without restart types leaves every restart count, and so every set-piece shot, at 0.
  const recorded = totals.some((r) => r.origin === 'set_pieces' && (r.restarts ?? 0) + r.shots > 0);
  if (!recorded) {
    return new CardBuilder({
      ...base,
      emptyReason:
        'The data source records no corners, free kicks or long throws for these matches, so set pieces cannot be counted.',
    });
  }

  const ranked = n > 1;
  const find = (side: string, origin: string): SetPieceTotalRow | undefined => {
    const row = totals.find((r) => r.side === side && r.origin === origin);
    if (!row || ranked) return row;
    return {
      ...row,
      rank_shots: null,
      rank_shots_lo: null,
      rank_shots_hi: null,
      rank_xg: null,
      rank_xg_lo: null,
      rank_xg_hi: null,
    };
  };
  const rows = SIDES.flatMap((side) =>
    Object.entries(ROW_LABELS).flatMap(([origin, label]) => {
      const row = find(side, origin);
      return row ? [{ ...row, label }] : [];
    }),
  );
  const kpis = SIDES.flatMap((side) => {
    const row = find(side, 'set_pieces');
    return row
      ? [
          {
            ...row,
            id: `set_pieces_${side}`,
            label: side === 'for' ? 'Set pieces for' : 'Set pieces against',
            matches: s.matches,
            of: n,
          },
        ]
      : [];
  });

  const card = new CardBuilder({
    ...base,
    rows,
    kpis,
    insight: insightOf(ctx.name, find('for', 'set_pieces')),
    meta: {
      comp_season: ctx.compSeason,
      of: n,
      own_goals: { for: s.own_goals_for, against: s.own_goals_against },
      window_seconds: window,
      range: TUNABLES.team.setPieceRange.value,
      definition: `A set-piece shot follows the team's own corner, free kick in the opponent's half or throw-in into the box within ${window} seconds, in the same possession; a direct free kick is the shot itself. Penalties are separate and own goals belong to no type.`,
    },
  });
  if (!ranked) card.note('A league rank needs at least two teams in the competition-season.');
  if (kpis.some((k) => k.xg === null)) {
    card.note('The xG model was not applied, so there is no xG, xG rank or usual goal range.');
  }
  return card;
}

/** One sentence on the attack; a rank is never given without its likely range. */
function insightOf(name: string, row: SetPieceTotalRow | undefined): string {
  if (!row) return '';
  if (row.shots === 0) return `${name} had no set-piece shots.`;
  const most = (rank: number) => (rank === 1 ? 'most' : `${ordinal(rank)} most`);
  const likely = (lo: number, hi: number) =>
    lo === hi ? `likely ${ordinal(lo)}` : `likely ${ordinal(lo)} to ${ordinal(hi)}`;
  if (row.rank_xg !== null && row.rank_xg_lo !== null && row.rank_xg_hi !== null) {
    return `${name} made the ${most(row.rank_xg)} set-piece xG in the league (${likely(row.rank_xg_lo, row.rank_xg_hi)}).`;
  }
  if (row.rank_shots !== null && row.rank_shots_lo !== null && row.rank_shots_hi !== null) {
    return `${name} took the ${most(row.rank_shots)} set-piece shots in the league (${likely(row.rank_shots_lo, row.rank_shots_hi)}).`;
  }
  return `${name} scored ${row.goals} ${row.goals === 1 ? 'goal' : 'goals'} from ${row.shots} set-piece ${row.shots === 1 ? 'shot' : 'shots'}.`;
}

type Shot = TeamSetPieces['shots']['for'][number];
type Target = TeamSetPieces['targets'][number];

/**
 * Who shot from the team's delivered set pieces, most xG first. A direct free kick is left out:
 * it belongs to the taker.
 */
function targetsOf(shots: readonly Shot[]): Target[] {
  const players = new Map<number, Target>();
  for (const s of shots) {
    if (s.origin === 'direct_free_kick' || s.player_id === null || s.player === null) continue;
    let t = players.get(s.player_id);
    if (!t) {
      t = { player_id: s.player_id, name: s.player, shots: 0, goals: 0, xg: null };
      players.set(s.player_id, t);
    }
    t.shots += 1;
    if (s.is_goal) t.goals += 1;
    if (s.xg !== null) t.xg = (t.xg ?? 0) + s.xg;
  }
  return [...players.values()]
    .sort((a, b) => (b.xg ?? -1) - (a.xg ?? -1) || b.shots - a.shots || a.player_id - b.player_id)
    .slice(0, PEOPLE_LIMIT);
}

/** The set-piece shots of both sides in the team's matches, its targets and its takers. */
export async function readSetPieces(
  db: Db,
  teamId: number,
  compSeason: string,
): Promise<TeamSetPieces> {
  const marks = SET_PIECE_ORIGINS.map(() => '?').join(', ');
  const rows = await db.all<Shot & { side: (typeof SIDES)[number] }>(
    `SELECT s.event_id::VARCHAR AS event_id, s.minute, s.x, s.y, s.xg, s.outcome, s.is_goal,
            s.body_part, s.player_id::INTEGER AS player_id, ${KNOWN_NAME} AS player, o.origin,
            CASE WHEN o.team_id = t.team_id THEN 'for' ELSE 'against' END AS side
     FROM shot_origin o
     JOIN shots s ON s.event_id = o.event_id
     JOIN matches m ON m.match_id = o.match_id
     JOIN team_match t ON t.match_id = o.match_id AND t.team_id = ?
     LEFT JOIN players p ON p.player_id = s.player_id
     WHERE m.comp_season = ? AND o.origin IN (${marks})
     ORDER BY o.match_id, s.minute, o.event_id`,
    [teamId, compSeason, ...SET_PIECE_ORIGINS],
  );
  const shotsOf = (side: (typeof SIDES)[number]): Shot[] =>
    rows.filter((r) => r.side === side).map(({ side: _side, ...shot }) => shot);
  const shots = { for: shotsOf('for'), against: shotsOf('against') };
  const takers = await db.all<TeamSetPieces['takers'][number]>(
    `SELECT k.player_id::INTEGER AS player_id, ${KNOWN_NAME} AS name, k.corners, k.free_kicks,
            k.long_throws, k.direct_free_kicks, k.direct_goals, k.shots, k.goals, k.xg
     FROM team_set_piece_taker k
     JOIN players p ON p.player_id = k.player_id
     WHERE k.team_id = ? AND k.comp_season = ?
     ORDER BY k.corners + k.free_kicks + k.long_throws + k.direct_free_kicks DESC,
              k.xg DESC NULLS LAST, k.player_id
     LIMIT ${PEOPLE_LIMIT}`,
    [teamId, compSeason],
  );
  return {
    team_id: teamId,
    comp_season: compSeason,
    shots,
    targets: targetsOf(shots.for),
    takers,
  };
}
