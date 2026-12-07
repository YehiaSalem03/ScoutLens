/** Loads the exported models the build applies (xG for shots, xT for events). */
import { loadXgApplier } from './xg-apply.ts';
import type { XgApplier } from './xg-apply.ts';
import { loadXtGrid } from './xt.ts';
import type { XtGrid } from './xt.ts';

export interface AppliedModels {
  xg: XgApplier;
  xt: XtGrid;
}

export async function loadAppliedModels(): Promise<AppliedModels> {
  return { xg: await loadXgApplier(), xt: await loadXtGrid() };
}
