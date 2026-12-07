/**
 * Data checks over a built DuckDB. They run on every scope (fixtures included) and fail
 * loudly: a build that passes `data:check` is internally consistent, which is what the
 * later metric phases rely on.
 *
 * Severity: `fail` stops the run (exit code 1); `warn` is reported but does not.
 * A score mismatch is a warn because upstream data has rare genuine inconsistencies;
 * the count is printed so a jump is visible.
 */
import { BRIDGE_TOLERANCE, bridgeTotal, gdBridge } from '../transforms/team/bridge.ts';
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

export async function runChecks(duckdbPath: string): Promise<CheckResult[]> {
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
          : wrong.map((r) => `${r.name} ${r.pts} (real ${PL_1516_FINAL_POINTS[r.name] ?? '?'})`).join(', '),
      );
    }
  } finally {
    duck.close();
  }
  return results;
}
