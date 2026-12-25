/**
 * data_version = sha256(pipeline_version + sorted(match_id:last_updated) + xg_model_id
 * + xt_grid_id + tunables hash [+ roles_id] [+ xgot_id] [+ shrinkage_id] [+ vaep_id] [+ similarity_id] [+ ratings_id]
 * [+ settings_id] [+ case_study_id])[:12] (docs/PLAN.md s6).
 *
 * Design position: it changes when, and only when, the data an answer was computed
 * from changes, so every API cache and AI narration keyed on it invalidates by itself.
 * The tunables hash is the hash of the tunables source file: a threshold change moves
 * the data_version without the pipeline having to import the shared package (which is
 * TypeScript without file extensions and cannot be run by Node directly).
 */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { REPO_ROOT } from '../paths.ts';

export interface DataVersionInput {
  pipelineVersion: string;
  /** "match_id:last_updated" strings; order does not matter. */
  matchStamps: string[];
  xgModelId: string;
  xtGridId: string;
  /** Content id of the exported role centroids; 'none' (or absent) leaves the hash as it was before roles existed. */
  rolesId?: string;
  /** Content id of the xGOT model; absent or 'none' leaves the hash as it was before xGOT existed. */
  xgotId?: string;
  /** Content id of the shrinkage priors; absent or 'none' leaves the hash as it was before shrinkage existed. */
  shrinkageId?: string;
  /** Content id of the VAEP models; absent or 'none' leaves the hash as it was before VAEP existed. */
  vaepId?: string;
  /** Content id of the similarity whitening; absent or 'none' leaves the hash as it was before it existed. */
  similarityId?: string;
  /** Content id of the rating weights and midfield split; absent or 'none' for a build without ratings. */
  ratingsId?: string;
  /** Names build settings that differ from the tunables; absent leaves the hash as it was. */
  settingsId?: string;
  /** Id of the loaded case study results; absent leaves the hash as it was. */
  caseStudyId?: string | undefined;
  tunablesHash: string;
}

export function computeDataVersion(input: DataVersionInput): string {
  const text = [
    input.pipelineVersion,
    [...input.matchStamps].sort().join(','),
    input.xgModelId,
    input.xtGridId,
    input.tunablesHash,
    ...(input.rolesId && input.rolesId !== 'none' ? [input.rolesId] : []),
    ...(input.xgotId && input.xgotId !== 'none' ? [input.xgotId] : []),
    ...(input.shrinkageId && input.shrinkageId !== 'none' ? [input.shrinkageId] : []),
    ...(input.vaepId && input.vaepId !== 'none' ? [input.vaepId] : []),
    ...(input.similarityId && input.similarityId !== 'none' ? [input.similarityId] : []),
    ...(input.ratingsId && input.ratingsId !== 'none' ? [input.ratingsId] : []),
    ...(input.settingsId ? [input.settingsId] : []),
    ...(input.caseStudyId ? [input.caseStudyId] : []),
  ].join('|');
  return createHash('sha256').update(text).digest('hex').slice(0, 12);
}

/** Hash of packages/shared/src/tunables.ts, or 'none' when that file is not available (e.g. a slim image). */
export async function tunablesHash(root = REPO_ROOT): Promise<string> {
  try {
    const text = await readFile(join(root, 'packages', 'shared', 'src', 'tunables.ts'), 'utf8');
    return createHash('sha256').update(text).digest('hex').slice(0, 16);
  } catch {
    return 'none';
  }
}
