/**
 * Which stretches of a season stand out, worked out here so a model does not have to compare eight
 * rows of figures itself. Compared per match, because the last stretch of a season is a short one.
 */
export interface Stretch {
  first: number;
  last: number;
  pts: number;
}

export function blockMarks(stretches: readonly Stretch[]): string[][] {
  const marks: string[][] = stretches.map(() => []);
  if (stretches.length < 2) return marks;
  const rate = stretches.map((s) => s.pts / (s.last - s.first + 1));
  const mark = (
    values: readonly (number | null)[],
    target: number,
    one: string,
    shared: string,
  ) => {
    const at = values.flatMap((v, i) => (v === target ? [i] : []));
    for (const i of at) marks[i]?.push(at.length > 1 ? shared : one);
  };
  const best = Math.max(...rate);
  const worst = Math.min(...rate);
  // A level season has no stretch to point at.
  if (best === worst) return marks;
  mark(
    rate,
    best,
    'most points per match of the season',
    'joint most points per match of the season',
  );
  mark(rate, worst, 'fewest points per match', 'joint fewest points per match');
  const change = rate.map((r, i) => (i === 0 ? null : r - (rate[i - 1] as number)));
  const known = change.filter((c) => c !== null);
  const rise = Math.max(...known);
  const fall = Math.min(...known);
  const up = 'biggest improvement on the stretch before';
  const down = 'biggest drop from the stretch before';
  if (rise > 0) mark(change, rise, up, `joint ${up}`);
  if (fall < 0) mark(change, fall, down, `joint ${down}`);
  return marks;
}
