/**
 * Fills `shots.xgot` for every on-target, non-penalty shot with a 3D end location.
 *
 * Design position: like xG, computed once in the build and stored, so the API never loads a model.
 * Shots that are not on target (blocked, off target, post) have no post-shot value and stay NULL.
 */
import type { DuckDBConnection } from '@duckdb/node-api';
import { rows } from '../build/duck.ts';
import { ON_TARGET_OUTCOMES, XGOT_EXPORT_DIR, loadXgotCoefficients, predictXgot } from './xgot.ts';
import type { XgShotInput } from './xg.ts';

export interface XgotApplier {
  modelId: string;
  score(shot: XgShotInput): number;
}

export async function loadXgotApplier(dir: string = XGOT_EXPORT_DIR): Promise<XgotApplier> {
  const model = await loadXgotCoefficients(dir);
  return { modelId: model.model_id, score: (shot) => predictXgot(model, shot) };
}

type ShotRow = XgShotInput & { event_id: string };

const INSERT_CHUNK = 500;

/** Scores the on-target shots and writes `xgot`; returns how many rows were set. */
export async function applyXgot(conn: DuckDBConnection, applier: XgotApplier): Promise<number> {
  const outcomes = ON_TARGET_OUTCOMES.map((o) => `'${o}'`).join(', ');
  const shots = await rows<ShotRow>(
    conn,
    `SELECT event_id::VARCHAR AS event_id, x, y, body_part, shot_type, assist_type, first_time, under_pressure,
            defenders_in_cone::DOUBLE AS defenders_in_cone, gk_distance, gk_off_line,
            one_on_one, follows_dribble, deflected, end_y, end_z
     FROM shots
     WHERE NOT is_penalty AND outcome IN (${outcomes}) AND end_y IS NOT NULL AND end_z IS NOT NULL`,
  );
  if (shots.length === 0) return 0;
  await conn.run('CREATE TEMP TABLE shot_xgot (event_id UUID, xgot DOUBLE)');
  for (let i = 0; i < shots.length; i += INSERT_CHUNK) {
    const values = shots
      .slice(i, i + INSERT_CHUNK)
      .map((s) => `('${s.event_id}', ${applier.score(s)})`)
      .join(', ');
    await conn.run(`INSERT INTO shot_xgot VALUES ${values}`);
  }
  await conn.run(
    'UPDATE shots SET xgot = s.xgot FROM shot_xgot s WHERE shots.event_id = s.event_id',
  );
  await conn.run('DROP TABLE shot_xgot');
  return shots.length;
}
