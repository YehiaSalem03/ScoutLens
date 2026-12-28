/**
 * Fills `action_value`: a VAEP value for every action, from the cross-fitted models (vaep.ts, vaep-onnx.ts).
 *
 * Design position: matches are processed fold by fold in small batches, so memory stays flat (about 25k actions at a
 * time) and each ONNX call scores one fold's matches with the model that never saw them. Like xG, it is computed once
 * in the build and stored: the API never loads a model.
 */
import type { DuckDBConnection } from '@duckdb/node-api';
import { rows } from '../build/duck.ts';
import {
  ACTION_EVENT_TYPES,
  ACTION_TYPES,
  actionValues,
  buildFeatures,
  foldOf,
  groupOf,
  mapEvents,
  VAEP_EXPORT_DIR,
} from './vaep.ts';
import type { Action, RawEvent } from './vaep.ts';
import { createVaepScorer, loadVaepManifest } from './vaep-onnx.ts';
import type { VaepManifest, VaepScorer } from './vaep-onnx.ts';

export interface VaepApplier {
  modelId: string;
  manifest: VaepManifest;
  scorer: VaepScorer;
}

export async function loadVaepApplier(dir: string = VAEP_EXPORT_DIR): Promise<VaepApplier> {
  const manifest = await loadVaepManifest(dir);
  return { modelId: manifest.model_id, manifest, scorer: await createVaepScorer(manifest, dir) };
}

const MATCHES_PER_BATCH = 12;
const INSERT_CHUNK = 1000;

const TYPE_LIST = ACTION_EVENT_TYPES.map((t) => `'${t}'`).join(', ');

export const ACTION_GROUP_OF_TYPE: readonly string[] = ACTION_TYPES.map(groupOf);

/** Scores every action of the given matches (all in one fold) and returns the action rows and their values. */
export async function valueMatches(
  conn: DuckDBConnection,
  applier: VaepApplier,
  matchIds: readonly number[],
  fold: number,
): Promise<{
  actions: Action[];
  pScore: Float64Array;
  pConcede: Float64Array;
  vaep: ReturnType<typeof actionValues>;
}> {
  const events = await rows<RawEvent>(
    conn,
    `SELECT e.event_id::VARCHAR AS event_id, e.match_id, e.idx, e.period, e.minute, e.second, e.team_id, e.player_id,
            e.type, e.outcome, e.x, e.y, e.end_x, e.end_y, e.body_part, e.pass_type, e.pass_cross, e.duel_type,
            e.gk_type, e.card, COALESCE(s.is_penalty, FALSE) AS is_penalty
     FROM events e LEFT JOIN shots s ON s.event_id = e.event_id
     WHERE e.match_id IN (${matchIds.join(', ')}) AND e.type IN (${TYPE_LIST})`,
  );
  const actions = mapEvents(events);
  const features = buildFeatures(actions);
  const [pScore, pConcede] = await Promise.all([
    applier.scorer.score('scores', fold, features),
    applier.scorer.score('concedes', fold, features),
  ]);
  const vaep = actionValues(
    actions,
    pScore,
    pConcede,
    applier.manifest.priors,
    applier.manifest.same_phase_seconds,
  );
  return { actions, pScore, pConcede, vaep };
}

/** Writes `action_value` for every match in `events`; returns how many actions were valued. */
export async function applyVaep(conn: DuckDBConnection, applier: VaepApplier): Promise<number> {
  const k = applier.manifest.folds.k;
  const matchRows = await rows<{ match_id: number }>(
    conn,
    'SELECT DISTINCT match_id FROM events ORDER BY match_id',
  );
  const byFold: number[][] = Array.from({ length: k }, () => []);
  for (const m of matchRows) byFold[foldOf(m.match_id, k)]?.push(m.match_id);
  let total = 0;
  for (let fold = 0; fold < k; fold++) {
    const ids = byFold[fold] as number[];
    for (let i = 0; i < ids.length; i += MATCHES_PER_BATCH) {
      const { actions, pScore, pConcede, vaep } = await valueMatches(
        conn,
        applier,
        ids.slice(i, i + MATCHES_PER_BATCH),
        fold,
      );
      for (let c = 0; c < actions.length; c += INSERT_CHUNK) {
        const values: string[] = [];
        for (let j = c; j < Math.min(c + INSERT_CHUNK, actions.length); j++) {
          const a = actions[j] as Action;
          const type = ACTION_TYPES[a.type_id] as string;
          values.push(
            `('${a.event_id}', ${a.match_id}, ${a.player_id < 0 ? 'NULL' : a.player_id}, ${a.team_id}, '${type}', '${ACTION_GROUP_OF_TYPE[a.type_id]}', ${pScore[j]}, ${pConcede[j]}, ${vaep.offensive[j]}, ${vaep.defensive[j]}, ${vaep.vaep[j]})`,
          );
        }
        await conn.run(`INSERT INTO action_value VALUES ${values.join(', ')}`);
      }
      total += actions.length;
    }
  }
  return total;
}
