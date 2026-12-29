import type { PositionGroupId } from '@scoutlens/shared';
import type { PlayerSpeed } from '../ball-speed/ball-speed.math';
import type { Db } from '../data/duckdb.service';
import type { SimilarResult } from '../similarity/similarity.schemas';
import type { PlayerRating } from './rating-card';

/** One row of `player_season_metric` for the player being profiled. */
export interface PlayerMetricRow {
  metric_id: string;
  total: number | null;
  per90: number | null;
  percentile: number | null;
  pool_size: number;
  /** Split-half r of the metric in the competition-season (metric_reliability); absent or NULL when not measured. */
  r_half?: number | null;
  /** Minutes at which a per-90 of this metric reaches the target reliability; NULL when r is not above 0. */
  minutes_to_reliable?: number | null;
  /** Empirical-Bayes estimate and 80% interval (player_season_shrunk), in the metric's units; absent when none. */
  shrunk?: number | null;
  lo?: number | null;
  hi?: number | null;
  /** The shrunk value and the interval ends read against the raw percentile pool, "high is good". */
  pct?: number | null;
  pct_lo?: number | null;
  pct_hi?: number | null;
}

/** A match of the player's team(s), in chronological order. */
export interface TeamMatch {
  matchId: string;
  /** 1-based position in the team's season; the x axis of the form trend. */
  number: number;
  date: string;
}

/** Everything a profile card builder may read: one connection, one resolved player-season. */
export interface PlayerCtx {
  db: Db;
  playerId: number;
  name: string;
  compSeason: string;
  positionGroup: PositionGroupId | null;
  minutes: number;
  /** Metric rows of the player in `compSeason`, loaded once and shared by the cards that need them. */
  metrics(): Promise<PlayerMetricRow[]>;
  /**
   * Rows to show as estimates: every metric with a shrinkage estimate when the player is under the
   * minutes bar, even where a season row holds the total. At the bar, only metrics with no season row
   * (normally none). Loaded once.
   */
  estimates(): Promise<PlayerMetricRow[]>;
  /** The player's position ratings in `compSeason`, own group first; empty when unrated. Loaded once. */
  ratings(): Promise<PlayerRating[]>;
  /** The player's team(s)' matches in `compSeason`, chronological. */
  teamMatches(): Promise<TeamMatch[]>;
  /** The player's nearest neighbours in `compSeason` (the similarity engine's answer, `limit` rows). */
  similar(limit: number): Promise<SimilarResult>;
  /** The player's speed on the ball in `compSeason`, ranked; see the speed card. */
  ballSpeed(): Promise<PlayerSpeed>;
}
