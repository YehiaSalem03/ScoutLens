/**
 * The pitch maps of a player page in figures. A map is a cloud of points, which a model cannot
 * read, so what a person sees in it (where, how good, with which foot) is counted here.
 */
import { TUNABLES, type Card } from '@scoutlens/shared';

export type Row = Record<string, unknown>;
export interface MapRow extends Row {
  label: string;
  value: number;
  unit?: string;
}

const number = (v: unknown): number => (typeof v === 'number' ? v : 0);
const share = (part: number, whole: number) => (whole > 0 ? (100 * part) / whole : 0);

/** The penalty box in StatsBomb's 120 by 80 frame. */
const inBox = (r: Row) => number(r['x']) >= 102 && number(r['y']) >= 18 && number(r['y']) <= 62;

function shotFigures(rows: readonly Row[]): MapRow[] {
  const open = rows.filter((r) => r['is_penalty'] !== true);
  const goals = (list: readonly Row[]) => list.filter((r) => r['is_goal'] === true).length;
  const xg = (list: readonly Row[]) => list.reduce((t, r) => t + number(r['xg']), 0);
  const box = open.filter(inBox);
  const far = open.filter((r) => !inBox(r));
  const big = open.filter((r) => number(r['xg']) >= TUNABLES.match.bigChanceXg.value);
  const by = (part: string) => open.filter((r) => r['body_part'] === part);
  const out: MapRow[] = [
    { label: 'shots without penalties', value: open.length },
    { label: 'goals without penalties', value: goals(open) },
    { label: 'xG without penalties', value: xg(open) },
    { label: 'xG per shot without penalties', value: open.length > 0 ? xg(open) / open.length : 0 },
    {
      label: 'share of shots from inside the box',
      value: share(box.length, open.length),
      unit: '%',
    },
    { label: 'goals from inside the box', value: goals(box) },
    { label: 'shots from outside the box', value: far.length },
    { label: 'goals from outside the box', value: goals(far) },
    { label: 'shots from big chances', value: big.length },
    { label: 'goals from big chances', value: goals(big) },
    ...(['Right Foot', 'Left Foot', 'Head'] as const).flatMap((part) => [
      { label: `shots with the ${part.toLowerCase()}`, value: by(part).length },
      { label: `goals with the ${part.toLowerCase()}`, value: goals(by(part)) },
    ]),
  ];
  const penalties = rows.length - open.length;
  if (penalties > 0)
    out.push(
      { label: 'penalty shots', value: penalties },
      { label: 'penalty goals', value: goals(rows) - goals(open) },
    );
  return out;
}

function creationFigures(rows: readonly Row[]): MapRow[] {
  return [
    { label: 'passes that led to a shot', value: rows.length },
    { label: 'assists', value: rows.filter((r) => r['is_assist'] === true).length },
    {
      label: 'passes that led to a big chance',
      value: rows.filter((r) => r['is_big_chance'] === true).length,
    },
    { label: 'xG of the shots created', value: rows.reduce((t, r) => t + number(r['shot_xg']), 0) },
  ];
}

/** Bins are 5 yards square: 24 along the pitch, 16 across it. */
function touchFigures(rows: readonly Row[]): MapRow[] {
  const touches = (keep: (bx: number, by: number) => boolean) =>
    rows.reduce(
      (t, r) => t + (keep(number(r['bx']), number(r['by'])) ? number(r['touches']) : 0),
      0,
    );
  const all = touches(() => true);
  const part = (label: string, keep: (bx: number, by: number) => boolean): MapRow => ({
    label: `share of touches ${label}`,
    value: share(touches(keep), all),
    unit: '%',
  });
  return [
    { label: 'touches', value: all },
    part('in their own third', (bx) => bx < 8),
    part('in the middle third', (bx) => bx >= 8 && bx < 16),
    part('in the final third', (bx) => bx >= 16),
    part('on the left', (_bx, by) => by < 5),
    part('in the centre', (_bx, by) => by >= 5 && by < 11),
    part('on the right', (_bx, by) => by >= 11),
  ];
}

const FIGURES: Record<
  string,
  { kind: 'shots' | 'creation' | 'touches'; read: (r: readonly Row[]) => MapRow[] }
> = {
  shot_map: { kind: 'shots', read: shotFigures },
  chances_created: { kind: 'creation', read: creationFigures },
  heatmap: { kind: 'touches', read: touchFigures },
};

export const mapKind = (cardId: string) => FIGURES[cardId]?.kind;

/** Null for a map that was cut short: counts of part of the points would be wrong. */
export function mapFigures(cardId: string, card: Card): MapRow[] | null {
  const spec = FIGURES[cardId];
  if (!spec || card.meta['truncated'] === true) return null;
  return spec.read(card.rows);
}
