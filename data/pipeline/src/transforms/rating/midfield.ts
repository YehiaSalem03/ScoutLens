/**
 * The exported midfield split: reads it, assigns a midfielder to the nearer centroid and names the
 * content of a rating build.
 *
 * Design position: like the roles, the fit is offline (data/ml/ml/midfield) and the pipeline only applies
 * the committed numbers, so a build is deterministic. A build with no export still rates centre-backs.
 */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { BETWEEN_ROLES_RATIO, RATINGS } from '../../../../../packages/shared/src/ratings.ts';
import { REPO_ROOT } from '../../paths.ts';

export const MIDFIELD_EXPORT_DIR = join(REPO_ROOT, 'data', 'ml', 'exports', 'midfield');

/** The columns of midfield_style, in the order of the export's means, spreads and centroids. */
export const MIDFIELD_MEASURES = [
  'height',
  'defend_share',
  'create_share',
  'final_third_share',
] as const;

export interface MidfieldExport {
  midfield_id: string;
  measures: string[];
  mean: number[];
  sd: number[];
  centroids: { MID6: number[]; MID8: number[] };
}

/** The exported split, or undefined when it has not been fitted (midfielders then get no rating). */
export async function loadMidfield(
  dir: string = MIDFIELD_EXPORT_DIR,
): Promise<MidfieldExport | undefined> {
  let text: string;
  try {
    text = await readFile(join(dir, 'midfield.json'), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
  const model = JSON.parse(text) as MidfieldExport;
  if (model.measures.join() !== MIDFIELD_MEASURES.join())
    throw new Error(
      `the midfield export in ${dir} has other measures than the pipeline builds. Run python -m ml midfield again.`,
    );
  return model;
}

export interface MidfieldGroup {
  group: 'MID6' | 'MID8';
  betweenRoles: boolean;
}

/** The nearer centroid on the standardised measures (MID6 on a tie), and whether the other is close too. */
export function midfieldGroup(values: readonly number[], model: MidfieldExport): MidfieldGroup {
  const z = values.map((v, i) => {
    const sd = model.sd[i] as number;
    return sd > 0 ? (v - (model.mean[i] as number)) / sd : 0;
  });
  const distance = (centroid: readonly number[]): number =>
    Math.hypot(...z.map((v, i) => v - (centroid[i] as number)));
  const six = distance(model.centroids.MID6);
  const eight = distance(model.centroids.MID8);
  return {
    group: six <= eight ? 'MID6' : 'MID8',
    betweenRoles: Math.min(six, eight) >= BETWEEN_ROLES_RATIO * Math.max(six, eight),
  };
}

/** Content id of the weights and the split, which feeds data_version. */
export function ratingsIdOf(midfield: MidfieldExport | undefined): string {
  const body = JSON.stringify({
    ratings: RATINGS,
    betweenRoles: BETWEEN_ROLES_RATIO,
    midfield: midfield?.midfield_id ?? 'none',
  });
  return `ratings-${createHash('sha256').update(body).digest('hex').slice(0, 8)}`;
}
