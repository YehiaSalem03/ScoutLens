-- ScoutLens DuckDB schema (docs/PLAN.md section 6). Rebuilt in full for every data_version:
-- there are no migrations. Keys are StatsBomb ids; comp_season = '<competition_id>_<season_id>'.
-- Coordinates in events/shots are in the ACTING team's frame (120 x 80, attacking left to right);
-- use the events_home_frame view to compare two teams (trap 1).
-- Tables marked "later" are created empty here and filled by later phases (metrics, roles, ages).

CREATE TABLE meta (
  data_version TEXT, built_at TIMESTAMP, pipeline_version TEXT, xg_model_id TEXT,
  xt_grid_id TEXT, source_manifest_sha TEXT, coverage JSON, roles_id TEXT
);

CREATE TABLE competitions (
  comp_season TEXT PRIMARY KEY, competition_id INT, season_id INT, name TEXT, season_name TEXT,
  kind TEXT CHECK (kind IN ('league', 'tournament')), matches_claimed INT, matches_ingested INT
);

CREATE TABLE teams (
  team_id INT, comp_season TEXT, name TEXT, PRIMARY KEY (team_id, comp_season)
);

CREATE TABLE players (
  player_id INT PRIMARY KEY, name TEXT, nickname TEXT, country TEXT,
  birth_date DATE NULL, birth_date_source TEXT NULL, wikidata_qid TEXT NULL,
  -- Wikidata context, filled only where wikidata_qid matched (new columns go last: positional inserts).
  height_cm INT NULL, preferred_foot TEXT NULL, nationality TEXT NULL
);

CREATE TABLE matches (
  match_id INT PRIMARY KEY, comp_season TEXT, match_date DATE, stage TEXT, home_team_id INT, away_team_id INT,
  home_score INT, away_score INT, source_last_updated TIMESTAMP,
  -- Gameweek as the source numbers it (new columns go last: positional inserts).
  match_week INT NULL
);

CREATE TABLE player_match (
  match_id INT, player_id INT, team_id INT, minutes DOUBLE NULL, started BOOLEAN,
  position_group TEXT,
  -- Starting XI position name for starters (new columns go last: positional inserts); NULL for substitutes.
  start_position TEXT NULL,
  PRIMARY KEY (match_id, player_id)
);

-- The formation each team announced in a match, digits only ("4231"). Absent where the source has none.
CREATE TABLE team_match_formation (
  match_id INT, team_id INT, formation TEXT, PRIMARY KEY (match_id, team_id)
);

-- Not in the plan's list: one row per position spell, so the SEASON position group can be
-- the mode by minutes (trap 5) without re-reading lineups.
CREATE TABLE player_match_position (
  match_id INT, player_id INT, team_id INT, position TEXT, position_group TEXT NULL, minutes DOUBLE
);

CREATE TABLE events (
  event_id UUID PRIMARY KEY, match_id INT, idx INT, period INT, minute INT, second INT, t_ms BIGINT,
  team_id INT, player_id INT NULL, possession INT, play_pattern TEXT, type TEXT, outcome TEXT NULL,
  x DOUBLE NULL, y DOUBLE NULL, end_x DOUBLE NULL, end_y DOUBLE NULL, body_part TEXT NULL,
  under_pressure BOOLEAN, is_progressive BOOLEAN NULL, xt_added DOUBLE NULL, recipient_id INT NULL,
  -- Subtype fields StatsBomb nests under the type's detail; NULL where not applicable.
  pass_type TEXT NULL, pass_height TEXT NULL, pass_technique TEXT NULL, pass_cross BOOLEAN NULL,
  pass_cut_back BOOLEAN NULL, pass_switch BOOLEAN NULL, gk_type TEXT NULL, duel_type TEXT NULL,
  -- Booking shown on a Foul Committed or Bad Behaviour: 'Yellow Card', 'Second Yellow' or 'Red Card'.
  card TEXT NULL,
  -- The winner's side of an aerial duel (the loser's is a Duel with duel_type 'Aerial Lost'). FALSE on
  -- Pass, Clearance, Miscontrol and Shot without the flag; NULL on every other type.
  aerial_won BOOLEAN NULL,
  -- A defensive action within 5 seconds of the team losing the ball (StatsBomb's counterpress flag).
  counterpress BOOLEAN,
  -- The team in possession (StatsBomb's possession_team); the possession also holds the other
  -- team's pressures and duels, so team_id alone does not say whose possession it is.
  possession_team_id INT NULL
);

CREATE TABLE shots (
  event_id UUID PRIMARY KEY, match_id INT, team_id INT, player_id INT, x DOUBLE, y DOUBLE, minute INT,
  body_part TEXT NULL, technique TEXT NULL, shot_type TEXT NULL, assist_type TEXT NULL, first_time BOOLEAN,
  under_pressure BOOLEAN, defenders_in_cone INT NULL, gk_distance DOUBLE NULL, gk_off_line DOUBLE NULL,
  is_penalty BOOLEAN, outcome TEXT, is_goal BOOLEAN, xg DOUBLE NULL, xg_statsbomb DOUBLE NULL,
  key_pass_id UUID NULL, end_z DOUBLE NULL, end_y DOUBLE NULL,
  -- StatsBomb shot flags (present only when true, so FALSE when absent) and the defending keeper from the freeze frame.
  one_on_one BOOLEAN, follows_dribble BOOLEAN, deflected BOOLEAN, gk_id INT NULL,
  -- Post-shot xG (on-target, non-penalty shots only) and the top shot-feature contributions as JSON (xg_why).
  xgot DOUBLE NULL, xg_why VARCHAR NULL
);

-- Every player in a shot's freeze frame (the shooter is not in it), in the shooting team's frame like shots.x
-- and shots.y. No rows for a shot without a frame. Positions are known at the shot only.
CREATE TABLE shot_player (
  event_id UUID, match_id INT, player_id INT NULL, x DOUBLE, y DOUBLE, is_teammate BOOLEAN, is_keeper BOOLEAN
);

-- VAEP value of every action (ml/vaep): the models' P(score) and P(concede) for the state after the action and the
-- offensive, defensive and total value. action_type is the SPADL-like type, action_group the profile group (pass, carry,
-- dribble, shot, defend, other). Empty when the VAEP models were not applied.
CREATE TABLE action_value (
  event_id UUID, match_id INT, player_id INT NULL, team_id INT, action_type TEXT, action_group TEXT,
  p_score DOUBLE, p_concede DOUBLE, offensive DOUBLE, defensive DOUBLE, vaep DOUBLE
);

CREATE TABLE substitutions (
  match_id INT, team_id INT, t_ms BIGINT, minute INT, player_off INT, player_on INT
);

-- later (phase 2c)
CREATE TABLE player_season (
  comp_season TEXT, player_id INT, team_id INT, minutes DOUBLE, matches INT,
  position_group TEXT, age_at_start DOUBLE NULL, role_id INT NULL, role_label TEXT NULL,
  PRIMARY KEY (comp_season, player_id, team_id)
);

CREATE TABLE player_season_metric (
  comp_season TEXT, player_id INT, metric_id TEXT, total DOUBLE NULL, per90 DOUBLE NULL,
  percentile DOUBLE NULL, pool_size INT, PRIMARY KEY (comp_season, player_id, metric_id)
);

-- Per-match counts of every published and support metric, built from the same definitions as the
-- season table. Sparse: a player with no such action in a match has no row (a zero is implied).
-- `minutes` is the minutes played in that match, so per-90 values can be rebuilt from any subset.
CREATE TABLE player_match_metric (
  comp_season TEXT, match_id INT, player_id INT, metric_id TEXT, minutes DOUBLE NULL, total DOUBLE
);

-- Split-half reliability per competition-season and metric: r_half is the Pearson r between a
-- per-90 of a player in odd and even matches. minutes_to_reliable is the Spearman-Brown length at
-- which a per-90 reaches reliability.targetR, and is NULL when r is NULL or not above 0.
CREATE TABLE metric_reliability (
  comp_season TEXT, metric_id TEXT, r_half DOUBLE NULL, n_players INT, minutes_to_reliable DOUBLE NULL,
  PRIMARY KEY (comp_season, metric_id)
);

-- Score difference over elapsed play time (seconds), for each team of each match. diff is the
-- goals of the team minus the goals of the opponent during [start_s, end_s]. Goals are
-- shots.is_goal plus own goals.
CREATE TABLE match_state_timeline (
  match_id INT, team_id INT, start_s DOUBLE, end_s DOUBLE, diff INT
);

-- Game-state split of the metrics flagged gameState in the catalog. state is winning, drawing or
-- losing. minutes is the time the player spent in that state in the competition-season, and per90
-- is NULL when minutes is 0.
CREATE TABLE player_season_state_metric (
  comp_season TEXT, player_id INT, state TEXT, metric_id TEXT, minutes DOUBLE, total DOUBLE,
  per90 DOUBLE NULL, PRIMARY KEY (comp_season, player_id, state, metric_id)
);

-- Empirical-Bayes estimate of every player-metric with at least shrinkage.minMinutes of play, including
-- players under the per-90 bar. shrunk/lo/hi are in the metric's own units (per 90, or percent for a rate);
-- lo and hi are the 80% central posterior interval. post_sd is the sd of the rate itself and unit_var the
-- variance of one 90 minutes of play around it (NULL for rates), which together give a predictive range.
-- pct, pct_lo and pct_hi read the shrunk value and the interval ends against the raw percentile pool, in the
-- "high is good" direction (pct_lo <= pct_hi). NULL when the pool is under the minimum size.
CREATE TABLE player_season_shrunk (
  comp_season TEXT, player_id INT, metric_id TEXT, minutes DOUBLE, shrunk DOUBLE, lo DOUBLE, hi DOUBLE,
  post_sd DOUBLE, unit_var DOUBLE NULL, pct DOUBLE NULL, pct_lo DOUBLE NULL, pct_hi DOUBLE NULL,
  PRIMARY KEY (comp_season, player_id, metric_id)
);

-- z is the per-90 z-score vector; zw is the same vector after the exported noise whitening (NULL when no whitening
-- was applied to the group), which the Similar page takes the cosine of.
CREATE TABLE player_vector (
  comp_season TEXT, player_id INT, position_group TEXT, z DOUBLE[], zw DOUBLE[]
);

CREATE TABLE heatmap_bins (
  comp_season TEXT, player_id INT, bx INT, "by" INT, touches INT
);

-- Team tables (phase 2d). The plan leaves the aggregate columns open; these extend the
-- section 6 list with (a) own_goals_against, so the goal-difference bridge closes from one row,
-- (b) xpts_poisson, the Poisson-on-total comparison, and (c) the raw components of each ratio
-- (ppda_*, final_third_*, fwd_gain/move_distance, np_shots/npxg), so a season ratio is
-- sum(numerator) / sum(denominator) and never a mean of per-match ratios. xG-, xT- and
-- xPts-derived columns are NULL, not 0, when the model was not applied.
CREATE TABLE team_match (
  match_id INT, team_id INT, opp_id INT, gf INT, ga INT, own_goals_for INT, own_goals_against INT,
  xg_for DOUBLE, xg_against DOUBLE, xpts DOUBLE, xpts_poisson DOUBLE, pts INT,
  p_win DOUBLE, p_draw DOUBLE, p_loss DOUBLE,
  ppda DOUBLE NULL, field_tilt DOUBLE NULL, directness DOUBLE NULL, npxg_per_shot DOUBLE NULL, xt_for DOUBLE,
  np_shots INT, npxg DOUBLE, ppda_passes INT, ppda_actions INT,
  final_third_passes INT, opp_final_third_passes INT, fwd_gain DOUBLE, move_distance DOUBLE,
  -- Open-play possessions the team started within highTurnoverMetres of the opponent's goal, and
  -- how many of them ended in a shot.
  high_turnovers INT, high_turnover_shots INT,
  PRIMARY KEY (match_id, team_id)
);

-- League ranks: 1 = highest value, except xg_against and ppda where 1 = lowest (best defence,
-- most intense press). NULL when the value is NULL.
CREATE TABLE team_season (
  comp_season TEXT, team_id INT, matches INT, pts INT, gf INT, ga INT,
  own_goals_for INT, own_goals_against INT, xg_for DOUBLE, xg_against DOUBLE, xpts DOUBLE, xpts_poisson DOUBLE,
  ppda DOUBLE NULL, field_tilt DOUBLE NULL, directness DOUBLE NULL, npxg_per_shot DOUBLE NULL, xt_for DOUBLE,
  league_rank_pts INT, league_rank_xg_for INT, league_rank_xg_against INT, league_rank_ppda INT,
  league_rank_xpts INT, league_rank_field_tilt INT, league_rank_directness INT,
  league_rank_npxg_per_shot INT, league_rank_xt_for INT,
  -- Season totals; ranked per match played, 1 = most.
  high_turnovers INT, high_turnover_shots INT,
  league_rank_high_turnovers INT, league_rank_high_turnover_shots INT,
  PRIMARY KEY (comp_season, team_id)
);

-- weighted_percentile is NULL when the group has fewer than minGroupMinutes of minutes with a
-- published percentile; the row stays so a screen can say why instead of hiding the group.
CREATE TABLE position_strength (
  comp_season TEXT, team_id INT, position_group TEXT, weighted_percentile DOUBLE, minutes DOUBLE,
  PRIMARY KEY (comp_season, team_id, position_group)
);

-- Position ratings (packages/shared/src/ratings.ts) of players with the season minutes the percentiles
-- need. One row per player and rating group, two for a midfielder between roles, who is ranked in the
-- other group without counting for anyone else there (is_primary FALSE, pool_size one more). defending
-- and on_ball are NULL for midfielders.
CREATE TABLE player_rating (
  comp_season TEXT, player_id INT, rating_group TEXT, is_primary BOOLEAN, between_roles BOOLEAN,
  score DOUBLE, defending DOUBLE NULL, on_ball DOUBLE NULL, rank INT, pool_size INT,
  PRIMARY KEY (comp_season, player_id, rating_group)
);

-- The stats behind a rating. percentile is read in the rating group's pool with high always good, and is
-- NULL for a stat that is left out (too few attempts, too small a pool or a model not applied).
CREATE TABLE player_rating_metric (
  comp_season TEXT, player_id INT, rating_group TEXT, metric_id TEXT, weight DOUBLE, percentile DOUBLE NULL,
  PRIMARY KEY (comp_season, player_id, rating_group, metric_id)
);

-- How a midfielder plays, never how well: what the 6 and 8 split is read from. height is the average x of
-- the player's actions, the shares are of those actions or of completed passes.
CREATE TABLE midfield_style (
  comp_season TEXT, player_id INT, height DOUBLE NULL, defend_share DOUBLE NULL, create_share DOUBLE NULL,
  final_third_share DOUBLE NULL, PRIMARY KEY (comp_season, player_id)
);

-- Every event in the HOME team's frame: home events as recorded, away events flipped
-- (120 - x, 80 - y). Use it for anything comparing the two teams on one pitch.
CREATE VIEW events_home_frame AS
SELECT e.*,
  CASE WHEN e.team_id = m.home_team_id THEN e.x ELSE 120 - e.x END AS x_home,
  CASE WHEN e.team_id = m.home_team_id THEN e.y ELSE 80 - e.y END AS y_home,
  CASE WHEN e.team_id = m.home_team_id THEN e.end_x ELSE 120 - e.end_x END AS end_x_home,
  CASE WHEN e.team_id = m.home_team_id THEN e.end_y ELSE 80 - e.end_y END AS end_y_home
FROM events e JOIN matches m ON m.match_id = e.match_id;

-- One row per shot of a scored match (no shoot-outs), with the set piece it came from: corner,
-- free_kick, direct_free_kick, long_throw, penalty or open_play (docs/METRICS.md, "Set pieces").
-- Everything set-piece related reads this table. taker_id is who took the restart (the shooter for a
-- direct attempt). seconds_after is 0 for a direct attempt. Both are NULL for penalty and open_play.
CREATE TABLE shot_origin (
  event_id UUID PRIMARY KEY, match_id INT, team_id INT, origin TEXT, taker_id INT NULL,
  seconds_after DOUBLE NULL
);

-- Per team-season, side ('for' the team, or 'against' it) and type, zeros included. `set_pieces` is
-- the subtotal of corner, free_kick, direct_free_kick and long_throw, never to be added to them.
-- restarts counts the acting side's qualifying restarts (NULL for penalty and open_play). goals_lo and
-- goals_hi are the goals the same chances give in the central setPieceRange of cases. xg and goal
-- ranges are NULL when the xG model was not applied. Ranks exist for set_pieces and corner only: per
-- match played, 1 = most for, fewest against; rank_*_lo/hi are the likely range from resampling matches.
CREATE TABLE team_set_piece (
  comp_season TEXT, team_id INT, side TEXT, origin TEXT, restarts INT NULL, shots INT, goals INT,
  xg DOUBLE NULL, goals_lo INT NULL, goals_hi INT NULL,
  rank_shots INT NULL, rank_shots_lo INT NULL, rank_shots_hi INT NULL,
  rank_xg INT NULL, rank_xg_lo INT NULL, rank_xg_hi INT NULL,
  PRIMARY KEY (comp_season, team_id, side, origin)
);

-- Who took each team's set pieces in a season. corners, free_kicks, long_throws and
-- direct_free_kicks count the restarts the player took; direct_goals the goals from the last.
-- shots, goals and xg are what followed their corners, free kicks and long throws (direct free-kick
-- shots excluded); xg is NULL when the xG model was not applied.
CREATE TABLE team_set_piece_taker (
  comp_season TEXT, team_id INT, player_id INT, corners INT, free_kicks INT, long_throws INT,
  direct_free_kicks INT, direct_goals INT, shots INT, goals INT, xg DOUBLE NULL,
  PRIMARY KEY (comp_season, team_id, player_id)
);

-- The case study (docs/case-study/PROTOCOL.md), loaded from data/build/case-study.json when that file
-- was scored against this build's matches, pipeline and VAEP model. All four are empty otherwise.
-- Only the picks and the three named players are held. Names are joined from players and teams.
CREATE TABLE case_study (
  case_study_id TEXT PRIMARY KEY, freeze_date DATE, comp_season TEXT, picks_per_group INT,
  min_minutes_before INT, min_minutes_after INT, hit_percentile INT,
  position_groups JSON, verdict JSON, whole_ranking JSON, scored_against JSON
);

-- score is the value the rule ranks on. counted is FALSE for goalkeepers, whose outcome is NULL.
CREATE TABLE case_study_pick (
  rule TEXT, position_group TEXT, rank INT, player_id INT, team_id INT, score DOUBLE NULL,
  minutes_before DOUBLE, minutes_after DOUBLE, barely_played BOOLEAN, counted BOOLEAN,
  vaep90 DOUBLE NULL, percentile DOUBLE NULL, hit BOOLEAN NULL,
  vaep_no_shots90 DOUBLE NULL, percentile_no_shots DOUBLE NULL, hit_no_shots BOOLEAN NULL,
  -- VAEP with danger stopped, added after the results were known; NULL in a results file without it.
  vaep_danger90 DOUBLE NULL, percentile_danger DOUBLE NULL, hit_danger BOOLEAN NULL,
  gk_goals_prevented90 DOUBLE NULL,
  PRIMARY KEY (rule, position_group, rank)
);

-- One row per check, outcome view and rule. For random, hits is the expected number and lo and hi
-- are its exact 95% range as rates.
CREATE TABLE case_study_rate (
  check_id TEXT, view_id TEXT, rule TEXT, picks INT, hits DOUBLE, rate DOUBLE NULL,
  lo DOUBLE NULL, hi DOUBLE NULL, random_p DOUBLE NULL,
  minus_goals_assists DOUBLE NULL, minus_goals_assists_lo DOUBLE NULL, minus_goals_assists_hi DOUBLE NULL,
  minus_most_minutes DOUBLE NULL, minus_most_minutes_lo DOUBLE NULL, minus_most_minutes_hi DOUBLE NULL,
  PRIMARY KEY (check_id, view_id, rule)
);

-- The three named players, found or not.
CREATE TABLE case_study_player (
  player_key TEXT PRIMARY KEY, player_id INT, position_group TEXT NULL, team_id INT,
  minutes_before DOUBLE, rank INT NULL, pool_size INT, score DOUBLE NULL, found BOOLEAN,
  in_top_3 BOOLEAN, label TEXT, similar_method TEXT NULL, key_metrics JSON, also_picked_by JSON,
  similar_players JSON, after_freeze JSON
);
