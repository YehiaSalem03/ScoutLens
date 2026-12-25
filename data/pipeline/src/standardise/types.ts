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
  /** Gameweek from the source's `match_week`; NULL when absent. */
  matchWeek?: number | null;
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
  /*
   * Subtype fields StatsBomb nests under the type's detail object. They are optional so
   * a provider without them (Understat) can leave them out: absent is written as NULL.
   * NULL means "not recorded or not this kind of event", never a default.
   */
  pass_type?: string | null;
  pass_height?: string | null;
  pass_technique?: string | null;
  pass_cross?: boolean | null;
  pass_cut_back?: boolean | null;
  pass_switch?: boolean | null;
  gk_type?: string | null;
  /** Duel subtype: 'Tackle' or 'Aerial Lost'. */
  duel_type?: string | null;
  /** Booking on a Foul Committed or Bad Behaviour: 'Yellow Card', 'Second Yellow' or 'Red Card'. */
  card?: string | null;
  /**
   * The won side of an aerial duel. StatsBomb sets `aerial_won` on the winner's Pass, Clearance,
   * Miscontrol or Shot (the loser's is a Duel of type 'Aerial Lost'). FALSE on those four types when
   * absent, NULL on every other type.
   */
  aerial_won?: boolean | null;
  /**
   * StatsBomb's `counterpress`: a pressure or other defensive action within 5 seconds of the team
   * losing the ball. Present only when true, so FALSE when absent.
   */
  counterpress?: boolean;
  /** StatsBomb's `possession_team`: the team in possession during this event's possession. */
  possession_team_id?: number | null;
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
  /** Height at which the shot crossed the goal line; NULL when the end location is 2D. */
  end_z?: number | null;
  /** Where the shot crossed the goal line across the goal (StatsBomb y, 36 to 44 between the posts); NULL when unknown. */
  end_y?: number | null;
  /** StatsBomb shot flags, present only when true (so false, not NULL, when absent). */
  one_on_one?: boolean;
  follows_dribble?: boolean;
  deflected?: boolean;
  /** The defending goalkeeper's player id from the freeze frame; NULL without a frame. */
  gk_id?: number | null;
}

/** One player in a shot's freeze frame, in the shooting team's frame. */
export interface StdShotPlayer {
  event_id: string;
  match_id: number;
  player_id: number | null;
  x: number;
  y: number;
  is_teammate: boolean;
  is_keeper: boolean;
}

export interface StdPlayerMatch {
  match_id: number;
  player_id: number;
  team_id: number;
  minutes: number | null;
  started: boolean;
  position_group: string | null;
  /** Starting XI position name for starters (e.g. "Right Midfield"); NULL for substitutes. */
  start_position?: string | null;
}

/** A team's announced starting formation in one match, e.g. "4231" (digits only). */
export interface StdTeamFormation {
  match_id: number;
  team_id: number;
  formation: string;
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
  /** One row per team whose Starting XI carried a formation; empty for providers without one. */
  formations: StdTeamFormation[];
  /** One row per player in each shot's freeze frame; absent for providers without frames. */
  shotPlayers?: StdShotPlayer[];
}
