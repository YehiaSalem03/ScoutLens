/**
 * Standardised, provider-neutral shapes. Every provider (StatsBomb now, Understat
 * later behind DataProvider) maps into these, and everything downstream (Parquet,
 * DuckDB, the Python ML code) sees only these. Column names match docs/PLAN.md s6.
 *
 * Coordinates stay in the ACTING TEAM's frame (120 x 80, attacking left to right),
 * exactly as StatsBomb records them (trap 1). Use geometry.toHomeFrame or the
 * `events_home_frame` view whenever two teams' events are compared.
 */

export interface StdMatchInfo {
  matchId: number;
  compSeason: string;
  matchDate: string;
  stage: string | null;
  homeTeamId: number;
  homeTeamName: string;
  awayTeamId: number;
  awayTeamName: string;
  homeScore: number | null;
  awayScore: number | null;
  /** ISO-ish string as the source gave it; the incremental re-ingest key. */
  lastUpdated: string | null;
}

export interface StdEvent {
  event_id: string;
  match_id: number;
  idx: number;
  period: number;
  minute: number;
  second: number;
  /** Elapsed play time in ms (periods stacked by their real length), monotonic across the match. */
  t_ms: number;
  team_id: number;
  player_id: number | null;
  possession: number | null;
  play_pattern: string | null;
  type: string;
  outcome: string | null;
  x: number | null;
  y: number | null;
  end_x: number | null;
  end_y: number | null;
  body_part: string | null;
  under_pressure: boolean;
  recipient_id: number | null;
}

export interface StdShot {
  event_id: string;
  match_id: number;
  team_id: number;
  player_id: number;
  x: number;
  y: number;
  minute: number;
  body_part: string | null;
  technique: string | null;
  shot_type: string | null;
  assist_type: string | null;
  first_time: boolean;
  under_pressure: boolean;
  defenders_in_cone: number | null;
  gk_distance: number | null;
  gk_off_line: number | null;
  is_penalty: boolean;
  outcome: string;
  is_goal: boolean;
  /** Our own model's xG: NULL until the models are applied (phase 2b). */
  xg: number | null;
  xg_statsbomb: number | null;
  key_pass_id: string | null;
}

export interface StdPlayerMatch {
  match_id: number;
  player_id: number;
  team_id: number;
  minutes: number | null;
  started: boolean;
  position_group: string | null;
}

/** One position spell of one player in one match: the input for the season position mode. */
export interface StdPositionSpell {
  match_id: number;
  player_id: number;
  team_id: number;
  position: string;
  position_group: string | null;
  minutes: number;
}

export interface StdPlayer {
  player_id: number;
  name: string;
  nickname: string | null;
  country: string | null;
}

export interface StdSubstitution {
  match_id: number;
  team_id: number;
  t_ms: number;
  minute: number;
  player_off: number;
  player_on: number;
}

export interface StdMatchData {
  match: StdMatchInfo;
  events: StdEvent[];
  shots: StdShot[];
  playerMatches: StdPlayerMatch[];
  spells: StdPositionSpell[];
  players: StdPlayer[];
  substitutions: StdSubstitution[];
}
