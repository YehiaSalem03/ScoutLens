/**
 * Word lists for validator rules 9 and 10: the evaluative and trend words a model may use only
 * when a cited fact backs them.
 *
 * Design position: a band or a trend is decided in code (`bandOf`, `trendOf`), so the words that
 * express them are a closed list here. A word absent from the list is not policed; a word on the
 * list needs a fact in the same sentence whose band or trend allows it. Raw direction words
 * (rose, fell, up, down) are left out on purpose: whether a rise is good depends on polarity, which
 * is what the trend field already says, so only the evaluative words (improving, declining) are tied
 * to it.
 */
import type { Band, Trend } from '@scoutlens/shared';

export interface EvaluativeEntry {
  /** Lowercase terms, matched whole-word; hyphens and spaces are interchangeable. */
  readonly terms: readonly string[];
  /** Bands of a cited fact that make the word true. */
  readonly bands: readonly Band[];
}

/** Longest phrases first so "below average" is read before "average". */
export const EVALUATIVE_ENTRIES: readonly EvaluativeEntry[] = [
  { terms: ['below average', 'below-average'], bands: ['below_average', 'poor'] },
  { terms: ['above average', 'above-average'], bands: ['good', 'excellent'] },
  {
    terms: [
      'world class',
      'world-class',
      'excellent',
      'elite',
      'outstanding',
      'exceptional',
      'superb',
    ],
    bands: ['excellent'],
  },
  {
    terms: ['strong', 'good', 'solid', 'impressive', 'effective', 'productive', 'prolific'],
    bands: ['good', 'excellent'],
  },
  { terms: ['average', 'typical', 'ordinary', 'unremarkable', 'middling'], bands: ['average'] },
  {
    terms: ['modest', 'mediocre', 'underwhelming', 'subpar', 'sub-par'],
    bands: ['average', 'below_average', 'poor'],
  },
  {
    terms: [
      'weak',
      'poor',
      'poorly',
      'struggling',
      'struggles',
      'struggled',
      'dreadful',
      'lacklustre',
      'lackluster',
    ],
    bands: ['below_average', 'poor'],
  },
];

export interface TrendEntry {
  readonly terms: readonly string[];
  readonly trend: Trend;
}

export const TREND_ENTRIES: readonly TrendEntry[] = [
  {
    terms: ['improving', 'improved', 'improves', 'improvement', 'upturn', 'surging', 'sharpening'],
    trend: 'improving',
  },
  {
    terms: [
      'declining',
      'declined',
      'declines',
      'decline',
      'deteriorating',
      'deteriorated',
      'worsening',
      'worsened',
      'slumping',
      'slump',
      'regressed',
      'regressing',
      'slipping',
      'slipped',
      'dipped',
      'tailing off',
      'tailed off',
    ],
    trend: 'declining',
  },
  {
    terms: ['stable', 'steady', 'steadily', 'unchanged', 'flat', 'plateau', 'plateaued'],
    trend: 'stable',
  },
];

/** Comparatives that need two numeric facts to agree with their order ("{f1} is higher than {f2}"). */
export const RAW_COMPARATIVES = [
  'higher',
  'lower',
  'more',
  'fewer',
  'less',
  'greater',
  'larger',
  'bigger',
  'smaller',
] as const;
/** Comparatives read through polarity: better means more where higher is better, less where lower is. */
export const POLARITY_COMPARATIVES = ['better', 'worse'] as const;

function termPattern(term: string): string {
  return term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[ -]/g, '[ -]');
}

function build(entries: readonly { terms: readonly string[] }[]): RegExp[] {
  return entries.map(
    (e) =>
      new RegExp(
        `(?<![\\p{L}\\p{N}-])(?:${e.terms.map(termPattern).join('|')})(?![\\p{L}\\p{N}-])`,
        'giu',
      ),
  );
}

const EVALUATIVE_RES = build(EVALUATIVE_ENTRIES);
const TREND_RES = build(TREND_ENTRIES);

export interface EvaluativeHit {
  readonly word: string;
  readonly bands: readonly Band[];
}

/** Evaluative words in `plain` (placeholders already stripped), each phrase consumed once. */
export function findEvaluative(plain: string): EvaluativeHit[] {
  const hits: EvaluativeHit[] = [];
  let rest = plain;
  EVALUATIVE_ENTRIES.forEach((entry, i) => {
    const re = EVALUATIVE_RES[i] as RegExp;
    for (const m of rest.matchAll(re)) hits.push({ word: m[0].toLowerCase(), bands: entry.bands });
    // Blank what matched so "average" is not read again inside "below average".
    rest = rest.replace(re, ' ');
  });
  return hits;
}

export interface TrendHit {
  readonly word: string;
  readonly trend: Trend;
}

export function findTrendWords(plain: string): TrendHit[] {
  const hits: TrendHit[] = [];
  TREND_ENTRIES.forEach((entry, i) => {
    for (const m of plain.matchAll(TREND_RES[i] as RegExp))
      hits.push({ word: m[0].toLowerCase(), trend: entry.trend });
  });
  return hits;
}
