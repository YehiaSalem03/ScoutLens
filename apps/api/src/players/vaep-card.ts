/**
 * VAEP on the profile: the player's possession value per 90 split by action group, and the few actions
 * that moved a match most, each with the match and event index the replay needs to open at that moment.
 *
 * Design position: the pipeline values every action (action_value, out of fold); this file only sums and
 * lists. The list is capped (`player.topActions`) so the licensed per-action data cannot be enumerated.
 */
import { TUNABLES } from '@scoutlens/shared';
import { CardBuilder } from '../cards/card';
import type { Db } from '../data/duckdb.service';
import type { PlayerCtx } from './context';

const GROUPS = [
  { id: 'pass', label: 'Passes', metric: 'vaep_pass' },
  { id: 'carry', label: 'Carries', metric: 'vaep_carry' },
  { id: 'dribble', label: 'Take-ons', metric: 'vaep_dribble' },
  { id: 'shot', label: 'Shots', metric: 'vaep_shot' },
  { id: 'defend', label: 'Defending', metric: 'vaep_defend' },
  { id: 'other', label: 'Keeper, fouls and bad touches', metric: null },
] as const;

export const ACTION_LABEL: Readonly<Record<string, string>> = {
  pass: 'Pass',
  cross: 'Cross',
  corner: 'Corner',
  free_kick: 'Free-kick pass',
  throw_in: 'Throw-in',
  goal_kick: 'Goal kick',
  carry: 'Carry',
  take_on: 'Take-on',
  shot: 'Shot',
  shot_penalty: 'Penalty',
  tackle: 'Tackle',
  interception: 'Interception',
  clearance: 'Clearance',
  block: 'Block',
  recovery: 'Recovery',
  keeper: 'Keeper action',
  foul: 'Foul',
  bad_touch: 'Bad touch',
  aerial_lost: 'Lost aerial duel',
};

export interface TopActionRow {
  event_id: string;
  match_id: number;
  idx: number;
  minute: number;
  action_type: string;
  action_group: string;
  vaep: number;
  offensive: number;
  defensive: number;
  x: number;
  y: number;
  opponent: string | null;
}

const round = (v: number, dp: number): number => Math.round(v * 10 ** dp) / 10 ** dp;

/** The player's highest-value actions in a competition-season, at most `player.topActions` of them. */
export async function readTopActions(
  db: Db,
  playerId: number,
  compSeason: string,
  limit: number,
): Promise<TopActionRow[]> {
  const cap = Math.min(Math.max(1, Math.trunc(limit)), TUNABLES.player.topActions.value);
  return db.all<TopActionRow>(
    `SELECT av.event_id::VARCHAR AS event_id, av.match_id::INTEGER AS match_id, e.idx::INTEGER AS idx,
            e.minute::INTEGER AS minute, av.action_type, av.action_group, av.vaep, av.offensive, av.defensive,
            e.x, e.y, t.name AS opponent
     FROM action_value av
     JOIN events e ON e.event_id = av.event_id
     JOIN matches m ON m.match_id = av.match_id
     LEFT JOIN teams t ON t.comp_season = m.comp_season
       AND t.team_id = CASE WHEN av.team_id = m.home_team_id THEN m.away_team_id ELSE m.home_team_id END
     WHERE av.player_id = ? AND m.comp_season = ?
     ORDER BY av.vaep DESC, av.match_id, e.idx LIMIT ${cap}`,
    [playerId, compSeason],
  );
}

interface GroupSum {
  action_group: string;
  total: number;
  offensive: number;
  defensive: number;
  actions: number;
}

export async function buildVaep(ctx: PlayerCtx): Promise<CardBuilder> {
  const base = {
    id: 'vaep',
    title: 'Possession value (VAEP)',
    type: 'bar' as const,
    subtitle: 'Per 90, split by what the player did; whole competition-season',
  };
  const sums = await ctx.db.all<GroupSum>(
    `SELECT av.action_group, sum(av.vaep) AS total, sum(av.offensive) AS offensive, sum(av.defensive) AS defensive,
            count(*)::INTEGER AS actions
     FROM action_value av JOIN matches m ON m.match_id = av.match_id
     WHERE av.player_id = ? AND m.comp_season = ? GROUP BY av.action_group`,
    [ctx.playerId, ctx.compSeason],
  );
  if (sums.length === 0 || ctx.minutes <= 0) {
    return new CardBuilder({
      ...base,
      emptyReason: 'No action values were computed for this player in this competition-season.',
    });
  }
  const metrics = new Map((await ctx.metrics()).map((m) => [m.metric_id, m]));
  const per90 = (v: number): number => round((v * 90) / ctx.minutes, 3);
  const row = (
    id: string,
    label: string,
    s: Omit<GroupSum, 'action_group'>,
    metric: string | null,
  ) => ({
    group: id,
    label,
    per90: per90(s.total),
    offensive_per90: per90(s.offensive),
    defensive_per90: per90(s.defensive),
    actions: s.actions,
    percentile: metric ? (metrics.get(metric)?.percentile ?? null) : null,
  });
  const sumOf = (pick: (g: GroupSum) => number): number => sums.reduce((a, g) => a + pick(g), 0);
  const total = {
    total: sumOf((g) => g.total),
    offensive: sumOf((g) => g.offensive),
    defensive: sumOf((g) => g.defensive),
    actions: sumOf((g) => g.actions),
  };
  const rows = [
    row('total', 'All actions', total, 'vaep'),
    ...GROUPS.flatMap((g) => {
      const s = sums.find((x) => x.action_group === g.id);
      return s ? [row(g.id, g.label, s, g.metric)] : [];
    }),
  ];
  const card = new CardBuilder({
    ...base,
    rows,
    meta: {
      comp_season: ctx.compSeason,
      position_group: ctx.positionGroup,
      minutes: round(ctx.minutes, 0),
    },
  });
  card.note(
    'VAEP values each action by how much it changed the chance that its team scores, or concedes, in the next ten actions. Every value comes from a model that never saw the match.',
  );
  card.note(
    'It rewards what followed the action, so read it per 90 and by group, not as a ranking of quality. Percentiles compare with players of the same position group.',
  );
  return card;
}

export async function buildTopActions(ctx: PlayerCtx): Promise<CardBuilder> {
  const base = {
    id: 'top_actions',
    title: 'Biggest actions',
    type: 'table' as const,
    subtitle: 'The actions that moved a match most; open one to watch it',
  };
  const limit = TUNABLES.player.topActions.value;
  const found = await readTopActions(ctx.db, ctx.playerId, ctx.compSeason, limit);
  if (found.length === 0) {
    return new CardBuilder({
      ...base,
      emptyReason: 'No action values were computed for this player in this competition-season.',
    });
  }
  const rows = found.map((a) => ({
    event_id: a.event_id,
    match_id: a.match_id,
    idx: a.idx,
    minute: a.minute,
    action_type: a.action_type,
    label: ACTION_LABEL[a.action_type] ?? a.action_type,
    action_group: a.action_group,
    vaep: round(a.vaep, 3),
    offensive: round(a.offensive, 3),
    defensive: round(a.defensive, 3),
    opponent: a.opponent,
    x: a.x,
    y: a.y,
  }));
  const card = new CardBuilder({
    ...base,
    rows,
    meta: {
      comp_season: ctx.compSeason,
      shown_rows: rows.length,
      max_rows: limit,
      columns: [
        { key: 'label', label: 'Action' },
        { key: 'minute', label: 'Minute' },
        { key: 'opponent', label: 'Against' },
        { key: 'vaep', label: 'VAEP' },
      ],
    },
  });
  card.note(`The list is the top ${limit} by value, never the full set of the player's actions.`);
  return card;
}
