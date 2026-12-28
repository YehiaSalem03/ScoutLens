/**
 * Data checks over a built DuckDB. They run on every scope (fixtures included) and fail
 * loudly: a build that passes `data:check` is internally consistent, which is what the
 * metric steps rely on.
 *
 * Severity: `fail` stops the run (exit code 1); `warn` is reported but does not.
 * A score mismatch is a warn because upstream data has rare genuine inconsistencies;
 * the count is printed so a jump is visible.
 */
import type { DuckDBConnection } from '@duckdb/node-api';
import { compareWithOpenFootball, loadOpenFootball } from '../providers/openfootball.ts';
import type { OpenFootballLoad } from '../providers/openfootball.ts';
import {
  BRIDGE_TOLERANCE,
  bridgeTotal,
  gdBridge,
} from '../../../../packages/shared/src/gd-bridge.ts';
import { openDuck, rows } from './duck.ts';

export type CheckStatus = 'pass' | 'warn' | 'fail';

export interface CheckResult {
  name: string;
  status: CheckStatus;
  detail: string;
}

/**
 * Final Premier League 2015/16 points (a public fact, not provider data), keyed by the
 * StatsBomb team name. A build that disagrees has a wrong score, a missing match or a wrong
 * pts rule; this is the end-to-end check on real data that the synthetic fixtures cannot give.
 */
const PL_1516_FINAL_POINTS: Readonly<Record<string, number>> = {
  'Leicester City': 81,
  Arsenal: 71,
  'Tottenham Hotspur': 70,
  'Manchester City': 66,
  'Manchester United': 66,
  Southampton: 63,
  'West Ham United': 62,
  Liverpool: 60,
  'Stoke City': 51,
  Chelsea: 50,
  Everton: 47,
  'Swansea City': 47,
  Watford: 45,
  'West Bromwich Albion': 43,
  'Crystal Palace': 42,
  'AFC Bournemouth': 42,
  Sunderland: 39,
  'Newcastle United': 37,
  'Norwich City': 34,
  'Aston Villa': 17,
};

/** A player cannot have played more than a full extra-time match plus stoppage. */
const MAX_PLAUSIBLE_MINUTES = 135;

/** How many differences to name in a check's detail line before saying "and N more". */
const MAX_LISTED = 5;

const listed = (items: string[]): string =>
  items.length <= MAX_LISTED
    ? items.join('; ')
    : `${items.slice(0, MAX_LISTED).join('; ')}; and ${items.length - MAX_LISTED} more`;

export const OPENFOOTBALL_CHECK_NAME = 'Premier League 2015/16 scores and table match openfootball';

/**
 * Compares the built Premier League 2015/16 scores and points with openfootball's
 * independent copy. Only ever `pass` or `warn`: a mismatch can be a mistake in either
 * source, and an unreachable file must not fail a build. The hard-coded final table
 * (PL_1516_FINAL_POINTS) stays the authoritative check, so a `warn` here says so.
 */
export async function checkOpenFootball(
  conn: DuckDBConnection,
  load: OpenFootballLoad,
): Promise<CheckResult> {
  const fallback = 'fell back to the built-in final table';
  if (!load.matches)
    return { name: OPENFOOTBALL_CHECK_NAME, status: 'warn', detail: `${load.note}; ${fallback}` };
  const built = await rows<{
    date: string;
    home: string;
    away: string;
    home_score: number;
    away_score: number;
  }>(
    conn,
    `SELECT m.match_date::VARCHAR AS date, h.name AS home, a.name AS away,
            m.home_score::INTEGER AS home_score, m.away_score::INTEGER AS away_score
       FROM matches m
       JOIN teams h ON h.team_id = m.home_team_id AND h.comp_season = m.comp_season
       JOIN teams a ON a.team_id = m.away_team_id AND a.comp_season = m.comp_season
      WHERE m.comp_season = '2_27' AND m.home_score IS NOT NULL AND m.away_score IS NOT NULL`,
  );
  const points = await rows<{ name: string; pts: number }>(
    conn,
    `SELECT t.name, s.pts::INTEGER AS pts FROM team_season s
       JOIN teams t ON t.team_id = s.team_id AND t.comp_season = s.comp_season
      WHERE s.comp_season = '2_27'`,
  );
  const result = compareWithOpenFootball(
    built.map((b) => ({
      date: b.date,
      home: b.home,
      away: b.away,
      homeScore: b.home_score,
      awayScore: b.away_score,
    })),
    load.matches,
    Object.fromEntries(points.map((p) => [p.name, p.pts])),
  );
  const problems = [
    ...result.scoreMismatches.map((m) => `score ${m}`),
    ...result.unmatchedBuilt.map((m) => `no openfootball match for ${m}`),
    ...result.tableMismatches.map((m) => `points ${m}`),
  ];
  if (problems.length === 0)
    return {
      name: OPENFOOTBALL_CHECK_NAME,
      status: 'pass',
      detail: `${result.compared} matches compared, ${points.length} teams`,
    };
  return {
    name: OPENFOOTBALL_CHECK_NAME,
    status: 'warn',
    detail: `${problems.length} difference(s): ${listed(problems)}; ${fallback}`,
  };
}

export interface CheckOptions {
  /** Loads the openfootball file; the default fetches and caches it. Tests pass a stub. */
  openfootball?: () => Promise<OpenFootballLoad>;
}

/** Float noise allowed between two sums of the same shots' xG. */
const XG_TOLERANCE = 1e-6;

/**
 * The set-piece types must add back up to each team's known figures. Penalties and open play are
 * types too, so only own goals sit outside them; `set_pieces` is a subtotal and is never summed.
 */
export async function checkSetPieces(conn: DuckDBConnection): Promise<CheckResult[]> {
  const count = async (sql: string): Promise<number> => {
    const r = await rows<{ n: string }>(conn, sql);
    return Number(r[0]?.n ?? 0);
  };
  const result = (name: string, off: number, severity: 'fail' | 'warn'): CheckResult => ({
    name,
    status: off === 0 ? 'pass' : severity,
    detail: `differences=${off}`,
  });
  const types = (excluded: string): string => `
    SELECT comp_season, team_id, side, sum(shots) AS shots, sum(goals) AS goals, sum(xg) AS xg
    FROM team_set_piece WHERE origin NOT IN (${excluded}) GROUP BY 1, 2, 3`;
  const sided = `
    SELECT s.comp_season, s.team_id, v.side,
      CASE v.side WHEN 'for' THEN s.gf ELSE s.ga END AS goals,
      CASE v.side WHEN 'for' THEN s.own_goals_for ELSE s.own_goals_against END AS own_goals,
      CASE v.side WHEN 'for' THEN s.xg_for ELSE s.xg_against END AS xg
    FROM team_season s CROSS JOIN (VALUES ('for'), ('against')) v(side)`;

  const xg = await count(`
    WITH season AS (${sided}), sp AS (${types(`'set_pieces'`)})
    SELECT count(*)::VARCHAR AS n FROM season LEFT JOIN sp USING (comp_season, team_id, side)
    WHERE season.xg IS NOT NULL AND (sp.xg IS NULL OR abs(sp.xg - season.xg) > ${XG_TOLERANCE})`);

  const nonPenalty = await count(`
    WITH tm AS (
      SELECT m.comp_season, t.team_id, v.side, sum(t_side.np_shots) AS shots, sum(t_side.npxg) AS npxg
      FROM team_match t
      CROSS JOIN (VALUES ('for'), ('against')) v(side)
      JOIN team_match t_side ON t_side.match_id = t.match_id
        AND t_side.team_id = CASE v.side WHEN 'for' THEN t.team_id ELSE t.opp_id END
      JOIN matches m ON m.match_id = t.match_id
      GROUP BY 1, 2, 3
    ), sp AS (${types(`'set_pieces', 'penalty'`)})
    SELECT count(*)::VARCHAR AS n FROM tm LEFT JOIN sp USING (comp_season, team_id, side)
    WHERE sp.shots IS DISTINCT FROM tm.shots
      OR (tm.npxg IS NOT NULL AND (sp.xg IS NULL OR abs(sp.xg - tm.npxg) > ${XG_TOLERANCE}))`);

  const goals = await count(`
    WITH season AS (${sided}), sp AS (${types(`'set_pieces'`)})
    SELECT count(*)::VARCHAR AS n FROM season LEFT JOIN sp USING (comp_season, team_id, side)
    WHERE sp.goals + season.own_goals IS DISTINCT FROM season.goals`);

  const sides = await count(`
    SELECT count(*)::VARCHAR AS n FROM (
      SELECT comp_season, origin FROM team_set_piece GROUP BY 1, 2
      HAVING sum(shots) FILTER (WHERE side = 'for') IS DISTINCT FROM sum(shots) FILTER (WHERE side = 'against')
        OR sum(goals) FILTER (WHERE side = 'for') IS DISTINCT FROM sum(goals) FILTER (WHERE side = 'against')
        OR sum(restarts) FILTER (WHERE side = 'for') IS DISTINCT FROM sum(restarts) FILTER (WHERE side = 'against')
        OR abs(COALESCE(sum(xg) FILTER (WHERE side = 'for'), 0)
             - COALESCE(sum(xg) FILTER (WHERE side = 'against'), 0)) > ${XG_TOLERANCE}
    )`);

  return [
    result("set-piece types add up to each team's xG for and against", xg, 'fail'),
    result('non-penalty types match the non-penalty shots and npxG', nonPenalty, 'fail'),
    result("goals by type plus own goals equal each team's goals", goals, 'warn'),
    result("the league's set pieces for equal its set pieces against", sides, 'fail'),
  ];
}

/**
 * Ranks sit inside their pool and are not shared, a player has one own group at most, and every stat
 * belongs to a rating. Empty tables pass: the frozen build has none.
 */
export async function checkRatings(conn: DuckDBConnection): Promise<CheckResult> {
  const [r] = await rows<{ off: string; ratings: string }>(
    conn,
    `SELECT (SELECT count(*) FROM player_rating)::VARCHAR AS ratings,
       ((SELECT count(*) FROM player_rating
          WHERE score < 0 OR score > 100 OR rank < 1 OR rank > pool_size)
        + (SELECT count(*) FROM (
             SELECT 1 FROM player_rating WHERE is_primary
             GROUP BY comp_season, player_id HAVING count(*) > 1))
        + (SELECT count(*) FROM (
             SELECT 1 FROM player_rating WHERE is_primary
             GROUP BY comp_season, rating_group, rank HAVING count(*) > 1))
        + (SELECT count(*) FROM player_rating_metric m
             ANTI JOIN player_rating p USING (comp_season, player_id, rating_group)))::VARCHAR AS off`,
  );
  const off = Number(r?.off);
  return {
    name: 'player ratings are consistent',
    status: off === 0 ? 'pass' : 'fail',
    detail: `rows=${r?.ratings ?? 0} differences=${off}`,
  };
}

/** The stored picks and hits are what the stored main rates were worked out from. Empty tables pass. */
export async function checkCaseStudy(conn: DuckDBConnection): Promise<CheckResult> {
  const [r] = await rows<{ studies: string; other: string; off: string }>(
    conn,
    `WITH main AS (SELECT * FROM case_study_rate WHERE check_id = 'main' AND rule <> 'random'),
     views AS (
       SELECT * FROM (VALUES ('vaep'), ('vaep_no_shots')) v(view_id)
       UNION SELECT view_id FROM main WHERE view_id = 'vaep_danger_stopped'
     ),
     counted AS (
       SELECT v.view_id, p.rule, count(*) AS picks,
         count(*) FILTER (WHERE CASE v.view_id
           WHEN 'vaep' THEN p.hit WHEN 'vaep_no_shots' THEN p.hit_no_shots ELSE p.hit_danger END) AS hits
       FROM case_study_pick p CROSS JOIN views v
       WHERE p.counted GROUP BY 1, 2
     )
     SELECT (SELECT count(*) FROM case_study)::VARCHAR AS studies,
       ((SELECT count(*) FROM case_study_pick) + (SELECT count(*) FROM case_study_rate)
         + (SELECT count(*) FROM case_study_player))::VARCHAR AS other,
       (SELECT count(*) FROM main m
          FULL JOIN counted c ON c.view_id = m.view_id AND c.rule = m.rule
        WHERE m.picks IS DISTINCT FROM c.picks OR m.hits IS DISTINCT FROM c.hits)::VARCHAR AS off`,
  );
  const studies = Number(r?.studies);
  const other = Number(r?.other);
  const off = Number(r?.off);
  const empty = studies === 0 && other === 0;
  return {
    name: 'case study picks and hits agree with its rates',
    status: empty || (studies === 1 && other > 0 && off === 0) ? 'pass' : 'fail',
    detail: empty ? 'not loaded' : `differences=${off}`,
  };
}

export async function runChecks(
  duckdbPath: string,
  options: CheckOptions = {},
): Promise<CheckResult[]> {
  const duck = await openDuck(duckdbPath, true);
  const results: CheckResult[] = [];
  const num = async (sql: string): Promise<number> => {
    const r = await rows<{ n: string | number }>(duck.conn, sql);
    return Number(r[0]?.n ?? 0);
  };
  const add = (name: string, status: CheckStatus, detail: string): void => {
    results.push({ name, status, detail });
  };
  try {
    const metaRows = await num('SELECT count(*) AS n FROM meta');
    const version = await rows<{ v: string }>(
      duck.conn,
      'SELECT data_version AS v FROM meta LIMIT 1',
    );
    add(
      'meta has one row with a 12-char data_version',
      metaRows === 1 && /^[0-9a-f]{12}$/.test(version[0]?.v ?? '') ? 'pass' : 'fail',
      `rows=${metaRows} data_version=${version[0]?.v ?? 'none'}`,
    );

    const comps = await rows<{
      comp_season: string;
      claimed: string;
      ingested: string;
      actual: string;
    }>(
      duck.conn,
      `SELECT c.comp_season, c.matches_claimed::VARCHAR AS claimed, c.matches_ingested::VARCHAR AS ingested,
              (SELECT count(*) FROM matches m WHERE m.comp_season = c.comp_season)::VARCHAR AS actual
       FROM competitions c ORDER BY 1`,
    );
    for (const c of comps) {
      const ok = c.ingested === c.actual;
      const gap = Number(c.claimed) - Number(c.ingested);
      add(
        `${c.comp_season}: matches table equals matches_ingested`,
        ok ? 'pass' : 'fail',
        `claimed=${c.claimed} ingested=${c.ingested} in table=${c.actual}${gap > 0 ? ` (${gap} missing upstream: caveat)` : ''}`,
      );
    }

    const orphanShots = await num(
      'SELECT count(*) AS n FROM shots s LEFT JOIN events e USING (event_id) WHERE e.event_id IS NULL',
    );
    add('every shot has an event', orphanShots === 0 ? 'pass' : 'fail', `orphans=${orphanShots}`);

    const badMinutes = await num(
      `SELECT count(*) AS n FROM player_match WHERE minutes < 0 OR minutes > ${MAX_PLAUSIBLE_MINUTES}`,
    );
    add(
      'player minutes are within 0..135',
      badMinutes === 0 ? 'pass' : 'fail',
      `out of range=${badMinutes}`,
    );

    const noPlayers = await num(
      'SELECT count(*) AS n FROM player_match pm LEFT JOIN players p USING (player_id) WHERE p.player_id IS NULL',
    );
    add(
      'every player_match has a players row',
      noPlayers === 0 ? 'pass' : 'fail',
      `missing=${noPlayers}`,
    );

    // Goals: shots scored + own goals credited must equal the recorded score (shoot-outs excluded).
    const mismatches = await num(
      `SELECT count(*) AS n FROM (
         SELECT m.match_id, m.home_score + m.away_score AS recorded,
                (SELECT count(*) FROM shots s WHERE s.match_id = m.match_id AND s.is_goal)
              + (SELECT count(*) FROM events e WHERE e.match_id = m.match_id AND e.type = 'Own Goal For') AS derived
         FROM matches m WHERE m.home_score IS NOT NULL AND m.away_score IS NOT NULL
       ) WHERE recorded <> derived`,
    );
    add(
      'goals in events equal the recorded scores',
      mismatches === 0 ? 'pass' : 'warn',
      `matches differing=${mismatches}`,
    );

    const noXg = await num('SELECT count(*) AS n FROM shots WHERE xg_statsbomb IS NULL');
    add('shots carry statsbomb xG', noXg === 0 ? 'pass' : 'warn', `shots without it=${noXg}`);

    const frame = await num(
      `SELECT count(*) AS n FROM events_home_frame f JOIN matches m USING (match_id)
       WHERE f.team_id <> m.home_team_id AND f.x IS NOT NULL AND abs(f.x_home - (120 - f.x)) > 1e-9`,
    );
    add(
      'away events are flipped in events_home_frame',
      frame === 0 ? 'pass' : 'fail',
      `wrong=${frame}`,
    );

    const teamRows = await num('SELECT count(*) AS n FROM team_match');
    const sidedMatches = await num(
      'SELECT count(*) * 2 AS n FROM matches WHERE home_score IS NOT NULL AND away_score IS NOT NULL',
    );
    add(
      'team_match has two rows per scored match',
      teamRows === sidedMatches ? 'pass' : 'fail',
      `rows=${teamRows} expected=${sidedMatches}`,
    );

    // 3 points per decisive match and 2 per draw: a team-season total that breaks this has a wrong pts.
    const pointsOff = await num(
      `SELECT abs((SELECT coalesce(sum(pts), 0) FROM team_season)
              - (SELECT coalesce(sum(CASE WHEN home_score = away_score THEN 2 ELSE 3 END), 0)
                 FROM matches WHERE home_score IS NOT NULL AND away_score IS NOT NULL)) AS n`,
    );
    add(
      'team_season points equal 3 per decisive match and 2 per draw',
      pointsOff === 0 ? 'pass' : 'fail',
      `difference=${pointsOff}`,
    );

    const seasons = await rows<Record<string, number | null>>(
      duck.conn,
      'SELECT gf, ga, own_goals_for, own_goals_against, xg_for, xg_against FROM team_season WHERE xg_for IS NOT NULL AND xg_against IS NOT NULL',
    );
    const unclosed = seasons.filter((r) => {
      const b = gdBridge({
        gf: Number(r['gf']),
        ga: Number(r['ga']),
        ownGoalsFor: Number(r['own_goals_for']),
        ownGoalsAgainst: Number(r['own_goals_against']),
        xgFor: Number(r['xg_for']),
        xgAgainst: Number(r['xg_against']),
      });
      return Math.abs(bridgeTotal(b) - b.goalDifference) > BRIDGE_TOLERANCE;
    }).length;
    add(
      'goal-difference bridge closes for every team season',
      unclosed === 0 ? 'pass' : 'fail',
      `unclosed=${unclosed} of ${seasons.length}`,
    );

    results.push(...(await checkSetPieces(duck.conn)));
    results.push(await checkCaseStudy(duck.conn));
    results.push(await checkRatings(duck.conn));

    // Only when the whole season is loaded: a partial scope would legitimately differ.
    const plRows = await rows<{ name: string; pts: number; matches: number }>(
      duck.conn,
      `SELECT t.name, s.pts, s.matches FROM team_season s
       JOIN teams t ON t.team_id = s.team_id AND t.comp_season = s.comp_season
       WHERE s.comp_season = '2_27'`,
    );
    if (plRows.length === 20 && plRows.every((r) => r.matches === 38)) {
      const wrong = plRows.filter((r) => PL_1516_FINAL_POINTS[r.name] !== r.pts);
      add(
        'Premier League 2015/16 points match the real final table',
        wrong.length === 0 ? 'pass' : 'fail',
        wrong.length === 0
          ? 'all 20 teams'
          : wrong
              .map((r) => `${r.name} ${r.pts} (real ${PL_1516_FINAL_POINTS[r.name] ?? '?'})`)
              .join(', '),
      );
      results.push(
        await checkOpenFootball(duck.conn, await (options.openfootball ?? loadOpenFootball)()),
      );
    }
  } finally {
    duck.close();
  }
  return results;
}
