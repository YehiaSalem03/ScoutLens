/**
 * What `player_vector.z` means: dimension names per position group, and the SQL that reads
 * one row per (competition-season, player).
 *
 * Design position: the vector has no column names in the database, so the dimension list is
 * rebuilt from the shared catalog under the same model availability the pipeline used. The
 * pipeline records which models it applied in `meta` (an id of 'none' = not applied), which
 * is read here, so a database built without xG yields shorter vectors AND the matching names.
 * A vector whose width disagrees with the list is refused (the caller reports it) instead of
 * comparing the wrong metrics.
 */
import { vectorMetricIds, type PositionGroupId } from '@scoutlens/shared';
import type { Db } from '../data/duckdb.service';

export async function readAvailability(db: Db): Promise<{ xg: boolean; xt: boolean }> {
  const [row] = await db.all<{ xg_model_id: string; xt_grid_id: string }>(
    'SELECT xg_model_id, xt_grid_id FROM meta LIMIT 1',
  );
  return { xg: !!row && row.xg_model_id !== 'none', xt: !!row && row.xt_grid_id !== 'none' };
}

export async function readDims(db: Db, group: PositionGroupId): Promise<string[]> {
  return vectorMetricIds(group, await readAvailability(db));
}

/**
 * One row per player-season: a mid-season transfer is one player-season in `player_vector` but
 * two in `player_season`, so minutes are summed and team/role come from the longest spell.
 */
export const PLAYER_SEASON_CTE = `ps AS (
  SELECT comp_season, player_id, sum(minutes) AS minutes, arg_max(team_id, minutes) AS team_id,
         max(age_at_start) AS age_at_start, arg_max(role_id, minutes) AS role_id,
         arg_max(role_label, minutes) AS role_label
  FROM player_season GROUP BY comp_season, player_id
)`;

export interface VectorRow {
  comp_season: string;
  player_id: number;
  name: string;
  nickname: string | null;
  position_group: PositionGroupId;
  z: number[];
  /** z after the exported noise whitening; null when none was applied to the group (the weighted cosine of z is used). */
  zw: number[] | null;
  minutes: number;
  team_id: number | null;
  team_name: string | null;
  competition_name: string | null;
  age_at_start: number | null;
  role_id: number | null;
  role_label: string | null;
}

/** Columns every vector query selects; `WHERE` clauses are appended by the caller. */
export const VECTOR_SELECT = `WITH ${PLAYER_SEASON_CTE}
SELECT v.comp_season, v.player_id, p.name, p.nickname, v.position_group, v.z, v.zw, ps.minutes, ps.team_id,
       t.name AS team_name, c.name AS competition_name, ps.age_at_start, ps.role_id, ps.role_label
FROM player_vector v
JOIN ps ON ps.comp_season = v.comp_season AND ps.player_id = v.player_id
JOIN players p ON p.player_id = v.player_id
LEFT JOIN teams t ON t.team_id = ps.team_id AND t.comp_season = v.comp_season
LEFT JOIN competitions c ON c.comp_season = v.comp_season`;
