/** Loads the exported models the build applies (xG and xGOT for shots, xT and VAEP for events). */
import { loadXgApplier } from './xg-apply.ts';
import type { XgApplier } from './xg-apply.ts';
import { loadXgotApplier } from './xgot-apply.ts';
import type { XgotApplier } from './xgot-apply.ts';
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
  shrinkage: ShrinkagePriors;
  vaep: VaepApplier;
}

export async function loadAppliedModels(): Promise<AppliedModels> {
  return {
    xg: await loadXgApplier(),
    xgot: await loadXgotApplier(),
    xt: await loadXtGrid(),
    shrinkage: await loadShrinkagePriors(),
    vaep: await loadVaepApplier(),
  };
}
