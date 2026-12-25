/** What a team card builder may read: loaded once per request, shared by the cards that need it. */
import type { PositionGroupId, RatingGroupId, ShortlistPlayer, TUNABLES } from '@scoutlens/shared';

export type TargetRule = typeof TUNABLES.actions.targetRule.value;

/** One `team_season` row, plus nothing else: builders never join in the builder. */
export interface TeamSeasonRow {
  team_id: number;
  comp_season: string;
  matches: number;
  pts: number;
  gf: number;
  ga: number;
  own_goals_for: number;
  own_goals_against: number;
  xg_for: number;
  xg_against: number;
  xpts: number;
  xpts_poisson: number | null;
  ppda: number | null;
  field_tilt: number | null;
  directness: number | null;
  npxg_per_shot: number | null;
  xt_for: number | null;
  league_rank_pts: number | null;
  league_rank_xg_for: number | null;
  league_rank_xg_against: number | null;
  league_rank_ppda: number | null;
  league_rank_xpts: number | null;
  league_rank_field_tilt: number | null;
  league_rank_directness: number | null;
  league_rank_npxg_per_shot: number | null;
  league_rank_xt_for: number | null;
  /** Open-play possessions started within 40 m of the opponent's goal, and those that ended in a shot. */
  high_turnovers: number;
  high_turnover_shots: number;
  league_rank_high_turnovers: number | null;
  league_rank_high_turnover_shots: number | null;
}

/** One match of the team, chronological; `number` is the 1-based match number in the season. */
export interface TeamMatchRow {
  match_id: string;
  number: number;
  date: string;
  opponent_id: number | null;
  opponent: string | null;
  home: boolean;
  gf: number;
  ga: number;
  xg_for: number;
  xg_against: number;
  pts: number;
  xpts: number;
}

export interface PositionRow {
  position_group: PositionGroupId;
  /** NULL when the group has too few minutes of ranked players; the row stays so the card can say why. */
  weighted_percentile: number | null;
  minutes: number;
}

/** A player from another team who would lift a weak group. */
export interface TargetRow {
  player_id: number;
  name: string;
  team: string | null;
  /**
   * The group's key-metric percentiles averaged, a type's weighted average when a type is named, or
   * the position rating when a rating group is.
   */
  weighted_percentile: number;
  minutes: number;
  role_label: string | null;
  /** The player type that put the player on the list; absent on the equal-average list. */
  type_id?: string;
  type_label?: string;
  /** The rating that ordered the player, with the pool it compares with; absent on other lists. */
  rating_group?: RatingGroupId;
  rating_label?: string;
  pool_size?: number;
  pool_label?: string;
  /** "rated among 36 holding midfielders", the words the recommended actions show. */
  pool_note?: string;
}

/** A player who could be suggested by type: the percentiles the group's types weigh or floor. */
export interface TargetPoolRow extends ShortlistPlayer {
  name: string;
  team: string | null;
  role_label: string | null;
}

export interface SetPieceRow {
  set_piece_xg: number;
  total_xg: number;
}

/** One `team_set_piece` row: a side's totals for one type, or the `set_pieces` subtotal. */
export interface SetPieceTotalRow {
  side: 'for' | 'against';
  origin: string;
  /** NULL for penalties and open play. */
  restarts: number | null;
  shots: number;
  goals: number;
  xg: number | null;
  goals_lo: number | null;
  goals_hi: number | null;
  rank_shots: number | null;
  rank_shots_lo: number | null;
  rank_shots_hi: number | null;
  rank_xg: number | null;
  rank_xg_lo: number | null;
  rank_xg_hi: number | null;
}

export interface TeamCtx {
  teamId: number;
  name: string;
  compSeason: string;
  season(): Promise<TeamSeasonRow>;
  /** Teams in the competition-season; the denominator of every league rank. */
  leagueSize(): Promise<number>;
  matches(): Promise<TeamMatchRow[]>;
  positions(): Promise<PositionRow[]>;
  setPiece(): Promise<SetPieceRow>;
  setPieceTotals(): Promise<SetPieceTotalRow[]>;
  /** Up to `limit` players of other teams in the group, best key-metric percentile first. */
  targets(group: PositionGroupId, limit: number): Promise<TargetRow[]>;
  /** How many players each rating group ranks; a group with no rating rows is absent. */
  ratingPools(): Promise<Partial<Record<RatingGroupId, number>>>;
  /** Up to `limit` players of other teams in the rating group, best rating first. */
  ratingTargets(group: RatingGroupId, limit: number): Promise<TargetRow[]>;
  /** Which list of targets comes first. */
  targetRule: TargetRule;
  /** Every player `targets` could list, with the percentiles the group's types read. */
  targetPool(group: PositionGroupId): Promise<TargetPoolRow[]>;
  /** Runs `make` once per request per key, so the actions card reuses the cards it reads. */
  memo<T>(key: string, make: () => Promise<T>): Promise<T>;
}

export const POSITION_LABELS: Record<PositionGroupId, string> = {
  GK: 'Goalkeeper',
  CB: 'Centre-back',
  FB: 'Full-back',
  DM_CM: 'Midfield',
  AM_W: 'Attacking midfield and wing',
  ST: 'Striker',
};
