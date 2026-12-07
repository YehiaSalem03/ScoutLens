/**
 * Data checks over a built DuckDB. They run on every scope (fixtures included) and fail
 * loudly: a build that passes `data:check` is internally consistent, which is what the
 * later metric phases rely on.
 *
 * Severity: `fail` stops the run (exit code 1); `warn` is reported but does not.
 * A score mismatch is a warn because upstream data has rare genuine inconsistencies;
 * the count is printed so a jump is visible.
 */
import { openDuck, rows } from './duck.ts';

export type CheckStatus = 'pass' | 'warn' | 'fail';

export interface CheckResult {
  name: string;
  status: CheckStatus;
  detail: string;
}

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
  } finally {
    duck.close();
  }
  return results;
}
