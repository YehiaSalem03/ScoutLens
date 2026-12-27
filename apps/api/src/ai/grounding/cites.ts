/**
 * Citations: how the model sees a tool's figures.
 *
 * Design position: the model writes its own sentences and copies `[fN]` after each figure, so every
 * figure it is given arrives already numbered, with its percentile as a second citable figure and
 * its band in words. The band word is the only judgement the model is offered, and `checkAnswer`
 * holds it to that.
 */
import { bandOf, ordinal, type Band, type FactKind } from '@scoutlens/shared';
import { isFigure, RATING_UNIT, type DataOutcome, type Figure } from '../agent/data/figures';
import type { FactRegistry } from './facts';

/** One word per band, each one the judgement lexicon accepts for that band. */
export const BAND_WORDS: Record<Band, string> = {
  excellent: 'elite',
  good: 'strong',
  average: 'average',
  below_average: 'weak',
  poor: 'weak',
};

/** Two decimals at most; large figures and counts are whole. */
export function formatFigure(value: number): string {
  if (Number.isInteger(value) || Math.abs(value) >= 100) return String(Math.round(value));
  return String(Number(value.toFixed(2)));
}

/** `[f1, f2]` written as `[f1][f2]`. */
export function splitCites(text: string): string {
  return text.replace(/\[(f\d+(?:\s*[,;]\s*f\d+)+)\]/g, (_m, list: string) =>
    list
      .split(/\s*[,;]\s*/)
      .map((id) => `[${id}]`)
      .join(''),
  );
}

/** The units a key name does not already say, kept so a rate is not read as a season total. */
const UNIT_WORDS: Record<string, string> = {
  'per 90': ' per 90',
  'season total': ' in the season',
};

function citeFigure(f: Figure, registry: FactRegistry, handle: string): string {
  const isPercentile = f.unit === 'percentile';
  // A position's strength is itself a percentile, so it has a band too.
  const band = f.band ?? (isPercentile ? bandOf(f.value) : null);
  const kind: FactKind = f.driver ? 'cause' : 'number';
  const register = (value: number, display: string, unit: string, field: string) =>
    registry.register({
      kind,
      value,
      display,
      ...(unit ? { unit } : {}),
      evidence: { toolHandle: handle, field },
      ...(band ? { band } : {}),
      ...(f.sample ? { lowSample: true } : {}),
    }).id;

  // A pool narrower than the position is named in the label too, which the answer check reads.
  const among = f.pool ? ` among ${f.pool}` : '';
  const percentileLabel = f.pool
    ? `${f.label.replace(/, percentile$/, '')}, percentile${among}`
    : `${f.label}, percentile`;

  if (isPercentile) {
    const whole = Math.round(f.value);
    const id = register(f.value, String(whole), f.unit, f.pool ? percentileLabel : f.label);
    return `${ordinal(whole)} percentile${among} [${id}]${band ? ` (${BAND_WORDS[band]})` : ''}`;
  }

  // A rating shows as a whole number, as on the player page.
  const rating = f.unit === RATING_UNIT;
  const display = rating ? String(Math.round(f.value)) : formatFigure(f.value);
  const id = register(f.value, display, f.unit, f.label);
  const word = f.band ? ` (${BAND_WORDS[f.band]})` : '';
  if (rating) return `${display} out of 100 [${id}]${word}`;
  if (f.unit === 'rank' || f.unit === 'place' || f.unit === 'would rank') {
    const size = f.of === undefined ? '' : ` of ${f.of} ${f.pool}`;
    return `${ordinal(f.value)} [${id}]${size}${word}`;
  }
  const main = `${display}${f.unit === '%' ? '%' : ''} [${id}]${UNIT_WORDS[f.unit] ?? ''}`;
  const notes: string[] = [];
  if (f.percentile !== undefined) {
    const whole = Math.round(f.percentile);
    const rank = register(f.percentile, String(whole), 'percentile', percentileLabel);
    notes.push(
      `${ordinal(whole)} percentile${among} [${rank}]${band ? `, ${BAND_WORDS[band]}` : ''}`,
    );
  }
  if (f.lower) notes.push('fewer is better here, and the percentile already counts that');
  if (f.sample) notes.push(f.sample);
  return notes.length > 0 ? `${main} (${notes.join('; ')})` : main;
}

/** Field-name parts that are not plain words. */
const KEY_WORDS: Record<string, string> = {
  np: 'non-penalty',
  npxg: 'non-penalty xG',
  xg: 'xG',
  xa: 'xA',
  xt: 'xT',
  xpts: 'xPts',
  vaep: 'VAEP',
  ppda: 'PPDA',
  sca: 'shot-creating actions',
  pct: 'rate',
  gk: 'goalkeeper',
};

const POSITION_WORDS: Record<string, string> = {
  GK: 'goalkeeper',
  CB: 'centre-back',
  FB: 'full-back',
  DM_CM: 'central midfielder',
  AM_W: 'attacking midfielder or winger',
  ST: 'striker',
};

/** `np_goals` as "non-penalty goals": a model repeats the words it is shown. */
export function keyWords(key: string): string {
  if (!/^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/.test(key)) return key;
  return key
    .split('_')
    .map((part) => KEY_WORDS[part] ?? part)
    .join(' ');
}

function inWords(value: unknown, registry: FactRegistry, handle: string): unknown {
  if (isFigure(value)) return citeFigure(value, registry, handle);
  if (typeof value === 'string') return POSITION_WORDS[value] ?? value;
  if (Array.isArray(value)) return value.map((v) => inWords(v, registry, handle));
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value).map(([k, v]) => [
      // First in a narrowed list is not first in the league, and the name is what a model repeats.
      isFigure(v) && v.unit === 'place' ? 'place in this list' : keyWords(k),
      inWords(v, registry, handle),
    ]),
  );
}

/** A tool's rows as the model reads them, such as `0.51 [f12] (91st percentile [f13], elite)`. */
export function annotate(
  outcome: Pick<DataOutcome, 'data'>,
  registry: FactRegistry,
  handle = 'data',
): string {
  return JSON.stringify(inWords(outcome.data, registry, handle));
}
