/** What a team card builder may read: loaded once per request, shared by the cards that need it. */
import type { PositionGroupId } from '@scoutlens/shared';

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

/** A player from another team who would lift a weak group: his key-metric percentiles averaged, as the group's are. */
export interface TargetRow {
  player_id: number;
  name: string;
  team: string | null;
  weighted_percentile: number;
  minutes: number;
  role_label: string | null;
}

export interface SetPieceRow {
  set_piece_xg: number;
  total_xg: number;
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
  /** Up to `limit` players of other teams in the group, best key-metric percentile first. */
  targets(group: PositionGroupId, limit: number): Promise<TargetRow[]>;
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

/** 1 -> "1st", 12 -> "12th": a rank read aloud, used in insight sentences. */
export function ordinal(n: number): string {
  const tail = n % 100;
  if (tail >= 11 && tail <= 13) return `${n}th`;
  return `${n}${{ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] ?? 'th'}`;
}
