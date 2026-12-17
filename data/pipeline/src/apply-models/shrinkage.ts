/**
 * The exported shrinkage priors (data/ml/exports/shrinkage/priors.json): one prior per metric and
 * position group, fitted by `python -m ml shrinkage export`. The pipeline only reads them, so
 * `data:build` needs no Python. Its content-hashed id feeds data_version.
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { REPO_ROOT } from '../paths.ts';

export const SHRINKAGE_EXPORT_DIR = join(REPO_ROOT, 'data', 'ml', 'exports', 'shrinkage');

export type ShrinkageFamily = 'gamma' | 'beta' | 'normal';

/** Parameters of one (metric, position group) prior; which keys are present depends on the family. */
export interface GroupPrior {
  alpha?: number;
  beta?: number;
  phi?: number;
  a?: number;
  b?: number;
  deff?: number;
  mu?: number;
  tau2?: number;
  n: number;
}

export interface MetricPrior {
  family: ShrinkageFamily;
  groups: Readonly<Record<string, GroupPrior>>;
}

export interface ShrinkagePriors {
  model_id: string;
  scope: string;
  /** Width of the published interval (0.8 = 80%). */
  level: number;
  min_minutes: number;
  metrics: Readonly<Record<string, MetricPrior>>;
}

export async function loadShrinkagePriors(
  dir: string = SHRINKAGE_EXPORT_DIR,
): Promise<ShrinkagePriors> {
  return JSON.parse(await readFile(join(dir, 'priors.json'), 'utf8')) as ShrinkagePriors;
}

/** No priors: every shrinkage column stays empty (a build with no models, or a unit test). */
export const NO_SHRINKAGE_ID = 'none';
