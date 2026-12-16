/**
 * Fills `shots.xg` with our own model's value for every shot.
 *
 * Design position: the model that ships is whichever the trainer's manifest names (logistic
 * regression via coefficients, or XGBoost via ONNX). Both read the same encoded features
 * (xg.ts), and the model id goes into `meta.xg_model_id` so a retrain invalidates caches.
 * xG is computed once here and stored: the API never loads a model.
 */
import type { DuckDBConnection } from '@duckdb/node-api';
import { rows } from '../build/duck.ts';
import { createOnnxXgScorer } from './xg-onnx.ts';
import { XG_EXPORT_DIR, explainShot, loadXgCoefficients, loadXgManifest, predictLr } from './xg.ts';
import type { XgShotInput } from './xg.ts';

export interface XgApplier {
  modelId: string;
  score(shots: XgShotInput[]): Promise<number[]>;
  /** JSON for `shots.xg_why` (top feature contributions), or null: only the logistic model is exactly explainable. */
  explain?(shot: XgShotInput): string | null;
}

export async function loadXgApplier(dir: string = XG_EXPORT_DIR): Promise<XgApplier> {
  const manifest = await loadXgManifest(dir);
  const coefficients = await loadXgCoefficients(dir);
  if (manifest.winner === 'xgb') {
    const scorer = await createOnnxXgScorer(coefficients.spec, manifest.onnx_input, dir);
    return {
      modelId: manifest.shipped_model_id,
      score: (shots) =>
        scorer
          .score(shots)
          .then((p) => p.map((v, i) => (shots[i]?.is_penalty ? coefficients.penalty_xg.value : v))),
    };
  }
  return {
    modelId: manifest.shipped_model_id,
    score: (shots) => Promise.resolve(shots.map((s) => predictLr(coefficients, s))),
    explain: (shot) => {
      const why = explainShot(coefficients, shot);
      return why ? JSON.stringify(why) : null;
    },
  };
}

type ShotRow = XgShotInput & { event_id: string };

const INSERT_CHUNK = 500;

/** Scores every shot in the `shots` table and writes `xg`; returns how many rows were set. */
export async function applyXg(conn: DuckDBConnection, applier: XgApplier): Promise<number> {
  const shots = await rows<ShotRow>(
    conn,
    `SELECT event_id::VARCHAR AS event_id, x, y, body_part, shot_type, assist_type, first_time,
            under_pressure, defenders_in_cone::DOUBLE AS defenders_in_cone, gk_distance, gk_off_line, is_penalty,
            one_on_one, follows_dribble, deflected
     FROM shots`,
  );
  if (shots.length === 0) return 0;
  const scores = await applier.score(shots);
  await conn.run('CREATE TEMP TABLE shot_xg (event_id UUID, xg DOUBLE, why VARCHAR)');
  for (let i = 0; i < shots.length; i += INSERT_CHUNK) {
    const values = shots
      .slice(i, i + INSERT_CHUNK)
      .map((s, j) => {
        const why = applier.explain?.(s) ?? null;
        return `('${s.event_id}', ${scores[i + j] as number}, ${why === null ? 'NULL' : `'${why.replace(/'/g, "''")}'`})`;
      })
      .join(', ');
    await conn.run(`INSERT INTO shot_xg VALUES ${values}`);
  }
  await conn.run(
    'UPDATE shots SET xg = s.xg, xg_why = s.why FROM shot_xg s WHERE shots.event_id = s.event_id',
  );
  await conn.run('DROP TABLE shot_xg');
  return shots.length;
}
