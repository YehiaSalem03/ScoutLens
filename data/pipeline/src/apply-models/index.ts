/** Loads the exported models the build applies (xG and xGOT for shots, xT for events). */
import { loadXgApplier } from './xg-apply.ts';
import type { XgApplier } from './xg-apply.ts';
import { loadXgotApplier } from './xgot-apply.ts';
import type { XgotApplier } from './xgot-apply.ts';
import { loadShrinkagePriors } from './shrinkage.ts';
import type { ShrinkagePriors } from './shrinkage.ts';
import { loadXtGrid } from './xt.ts';
import type { XtGrid } from './xt.ts';

export interface AppliedModels {
  xg: XgApplier;
  xgot: XgotApplier;
  xt: XtGrid;
  shrinkage: ShrinkagePriors;
}

export async function loadAppliedModels(): Promise<AppliedModels> {
  return {
    xg: await loadXgApplier(),
    xgot: await loadXgotApplier(),
    xt: await loadXtGrid(),
    shrinkage: await loadShrinkagePriors(),
  };
}
