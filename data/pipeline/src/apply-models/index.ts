/**
 * Loads the exported models the build applies (xG and xGOT for shots, xT and VAEP for events, the similarity
 * whitening for vectors, the midfield split for the ratings).
 *
 * Design position: with no folder given the committed exports are read. A build that names its own folder must find
 * every file there, because a silent skip would look like a finished build that lacks a model.
 */
import { join } from 'node:path';
import { loadMidfield } from '../transforms/rating/midfield.ts';
import type { MidfieldExport } from '../transforms/rating/midfield.ts';
import { loadRoles } from './roles.ts';
import type { RolesExport } from './roles.ts';
import { loadXgApplier } from './xg-apply.ts';
import type { XgApplier } from './xg-apply.ts';
import { loadXgotApplier } from './xgot-apply.ts';
import type { XgotApplier } from './xgot-apply.ts';
import { loadSimilarity } from './similarity.ts';
import type { SimilarityExport } from './similarity.ts';
import { loadShrinkagePriors } from './shrinkage.ts';
import type { ShrinkagePriors } from './shrinkage.ts';
import { loadVaepApplier } from './vaep-apply.ts';
import type { VaepApplier } from './vaep-apply.ts';
import { loadXtGrid } from './xt.ts';
import type { XtGrid } from './xt.ts';

export interface AppliedModels {
  xg: XgApplier;
  xgot: XgotApplier;
  xt: XtGrid;
  /** Absent only for a build whose priors are not fitted yet. */
  shrinkage?: ShrinkagePriors;
  vaep: VaepApplier;
  /** Absent when the baseline similarity ships (no exported whitening). */
  similarity?: SimilarityExport;
  /** The 6 and 8 split. Absent until it is fitted, and midfielders then get no rating. */
  midfield?: MidfieldExport;
}

const folderOf = (root: string | undefined, model: string): string | undefined =>
  root === undefined ? undefined : join(root, model);

/** The models fitted straight from the standardised data: everything except priors and whitening. */
export async function loadCoreModels(
  root?: string,
): Promise<Pick<AppliedModels, 'xg' | 'xgot' | 'xt' | 'vaep'>> {
  return {
    xg: await loadXgApplier(folderOf(root, 'xg')),
    xgot: await loadXgotApplier(folderOf(root, 'xgot')),
    xt: await loadXtGrid(folderOf(root, 'xt')),
    vaep: await loadVaepApplier(folderOf(root, 'vaep')),
  };
}

export async function loadAppliedModels(root?: string): Promise<AppliedModels> {
  const similarity = await loadSimilarity(folderOf(root, 'similarity'));
  if (root !== undefined && !similarity)
    throw new Error(
      `no similarity export in ${join(root, 'similarity')}. Run the similarity export into that folder first.`,
    );
  const midfield = await loadMidfield(folderOf(root, 'midfield'));
  return {
    ...(await loadCoreModels(root)),
    shrinkage: await loadShrinkagePriors(folderOf(root, 'shrinkage')),
    ...(similarity ? { similarity } : {}),
    ...(midfield ? { midfield } : {}),
  };
}

/** The roles of a build that names its own folder, where a missing file is an error. */
export async function loadRolesFrom(root: string): Promise<RolesExport> {
  const roles = await loadRoles(join(root, 'roles'));
  if (!roles)
    throw new Error(
      `no roles export in ${join(root, 'roles')}. Run the roles fit into that folder first.`,
    );
  return roles;
}
