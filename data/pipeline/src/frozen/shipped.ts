/**
 * What the committed exports chose, and the ids they carry.
 *
 * Design position: the frozen build refits the app's choices (model family, similarity method, which metrics get
 * priors, pinned role counts) without making a new selection. Only those choices are read here; no coefficient,
 * prior, grid or centroid ever is.
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export interface PinnedRoleCount {
  k: number | null;
  k_reason?: string;
}

export interface ShippedChoices {
  xgWinner: string;
  similarityMethod: string;
  priorMetrics: string[];
  /** labels.json without the role names, which describe the full-season roles. */
  roleCounts: Record<string, PinnedRoleCount>;
}

export async function readJson<T>(path: string): Promise<T> {
  return JSON.parse(await readFile(path, 'utf8')) as T;
}

export async function readShippedChoices(exportsDir: string): Promise<ShippedChoices> {
  const xg = await readJson<{ winner: string }>(join(exportsDir, 'xg', 'manifest.json'));
  const similarity = await readJson<{ shipped: string }>(
    join(exportsDir, 'similarity', 'manifest.json'),
  );
  const priors = await readJson<{ metrics: Record<string, unknown> }>(
    join(exportsDir, 'shrinkage', 'priors.json'),
  );
  const labels = await readJson<Record<string, PinnedRoleCount>>(
    join(exportsDir, 'roles', 'labels.json'),
  );
  return {
    xgWinner: xg.winner,
    similarityMethod: similarity.shipped,
    priorMetrics: Object.keys(priors.metrics),
    roleCounts: Object.fromEntries(
      Object.entries(labels).map(([group, { k, k_reason }]) => [
        group,
        { k, ...(k_reason === undefined ? {} : { k_reason }) },
      ]),
    ),
  };
}

const ID_FIELDS = {
  xg: ['xg', 'manifest.json', 'shipped_model_id'],
  xgot: ['xgot', 'manifest.json', 'shipped_model_id'],
  xt: ['xt', 'xt_grid.json', 'grid_id'],
  vaep: ['vaep', 'manifest.json', 'model_id'],
  shrinkage: ['shrinkage', 'priors.json', 'model_id'],
  similarity: ['similarity', 'manifest.json', 'similarity_id'],
  roles: ['roles', 'roles.json', 'roles_id'],
} as const;

export type ModelIds = Record<keyof typeof ID_FIELDS, string>;

/** The models a build of several leagues fits. */
export const CORE_MODELS: readonly (keyof ModelIds)[] = ['xg', 'xgot', 'xt', 'vaep'];

/** A model outside `fitted` has no files and reads as 'none'. */
export async function readModelIds(
  exportsDir: string,
  fitted?: readonly (keyof ModelIds)[],
): Promise<ModelIds> {
  const ids: Partial<ModelIds> = {};
  for (const [model, [folder, file, field]] of Object.entries(ID_FIELDS)) {
    if (fitted && !fitted.includes(model as keyof ModelIds)) {
      ids[model as keyof ModelIds] = 'none';
      continue;
    }
    const body = await readJson<Record<string, string>>(join(exportsDir, folder, file));
    ids[model as keyof ModelIds] = body[field] ?? 'none';
  }
  return ids as ModelIds;
}
