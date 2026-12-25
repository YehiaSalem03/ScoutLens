/**
 * Scores one real-data answer and sums up a run.
 *
 * Design position: the four measures are read from the answer's words by rule, so a run can be
 * repeated and compared. They do not replace reading the answers: whether a sentence is garbled or
 * a fact is misused is judged by a person.
 */
import { displayName } from '@scoutlens/shared';
import type { Check } from './checks';

export interface Answer {
  id: string;
  turn: number;
  question: string;
  ms: number;
  /** A model's words were shown (not the computed summary or a refusal). */
  source: 'ai' | 'deterministic';
  cause: string | null;
  model: string | null;
  text: string;
  blocks: readonly string[];
  calls: number;
  strongCalls: number;
  /** How hard the question proved to be. */
  difficulty?: 'easy' | 'medium' | 'hard';
  /** Each model request in order: its job, how long it took and who answered. */
  steps?: string[];
}

/** Rows of each query a check holds, by the SQL text. */
export type Rows = Readonly<Record<string, ReadonlyArray<Record<string, unknown>>>>;

export interface Score {
  answered: boolean;
  correct: boolean;
  position: boolean;
  /** Null when there is no weakness to name. */
  weakness: boolean | null;
  /** The checks that failed, for the reader. */
  missed: string[];
}

const HEDGES =
  /\b(?:it depends|hard to say|difficult to say|no clear|cannot (?:say|tell|judge|determine)|can't (?:say|tell)|not possible to|unclear|no single answer)\b/i;
const WEAKNESS =
  /(?:^|\n)\W*(?:watch|against)\b|\b(?:weak\w*|below[- ]average|below|struggl\w*|poor\w*|lack\w*|limited|concern\w*|worst|low\w*)\b/i;
const AGE = /\b(?:1[6-9]|[23]\d|4[0-5])\b(?!\s*(?:%|per|st\b|nd\b|rd\b|th\b|\.\d))/;
/** Team names whose first word alone says too little. */
const SHARED_FIRST_WORDS = new Set(['manchester', 'west']);

const plain = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[\u2013\u2014\u2212]/g, '-')
    .replace(/\u2019/g, "'")
    .replace(/''/g, "'");

const word = (text: string, part: string): boolean =>
  new RegExp(
    `(?<![\\p{L}\\p{N}])${part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`,
    'u',
  ).test(text);

function mentions(
  text: string,
  row: Record<string, unknown>,
  kind: NonNullable<Check['names']>['kind'],
): boolean {
  if (kind === 'player') {
    const name = plain(
      displayName({
        name: String(row['name']),
        nickname: (row['nickname'] ?? null) as string | null,
      }),
    );
    const last = name.split(/\s+/).at(-1) ?? name;
    return word(text, name) || (last.length >= 3 && word(text, last));
  }
  const value = plain(String(row['value']));
  if (kind === 'formation')
    return text.replace(/(\d)-(?=\d)/g, '$1').includes(value.replace(/-/g, ''));
  if (kind === 'text') return word(text, value);
  const first = value.split(' ')[0] ?? value;
  return word(text, value) || (!SHARED_FIRST_WORDS.has(first) && word(text, first));
}

export function score(answer: Answer, check: Check, rows: Rows): Score {
  const answered = answer.source === 'ai';
  const text = plain(answer.text);
  const has = (words: readonly string[]) => words.some((w) => text.includes(plain(w)));
  const missed: string[] = [];

  if (check.names) {
    const { sql, min, kind } = check.names;
    const found = (rows[sql] ?? []).filter((r) => mentions(text, r, kind));
    // Both sides of a shared name ("Kane") count once, so count names, not rows.
    const distinct = new Set(found.map((r) => JSON.stringify(r))).size;
    if (distinct < min) missed.push(`names ${distinct}/${min}`);
  }
  if (check.words && !has(check.words)) missed.push('words');
  if (check.direction) {
    const key = String(rows[check.direction.sql]?.[0]?.['key'] ?? '');
    if (!has(check.direction.words[key] ?? [])) missed.push(`direction ${key}`);
  }
  if (check.age && !AGE.test(text)) missed.push('age');

  const needsWeakness = check.weakness !== undefined && (rows[check.weakness]?.length ?? 0) > 0;
  const verdict = answer.text.split('\n')[0] ?? '';
  return {
    answered,
    correct: answered && missed.length === 0,
    position: answered && !HEDGES.test(verdict),
    weakness: needsWeakness
      ? answered && (answer.blocks.includes('caution') || WEAKNESS.test(answer.text))
      : null,
    missed,
  };
}

const median = (values: readonly number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
};

/** The run as a Markdown table and one line per answer that missed something. */
export function summarise(
  scored: ReadonlyArray<{ answer: Answer; score: Score }>,
  total: number,
): string {
  const count = (test: (s: (typeof scored)[number]) => boolean) => scored.filter(test).length;
  const weak = scored.filter((s) => s.score.weakness !== null);
  const strong = scored.reduce((n, s) => n + s.answer.strongCalls, 0);
  const rows: [string, string][] = [
    ['Questions done', `${scored.length} of ${total}`],
    ['Answered', `${count((s) => s.score.answered)}`],
    ['Correct', `${count((s) => s.score.correct)}`],
    ['Takes a position', `${count((s) => s.score.position)}`],
    ['Names a weakness', `${weak.filter((s) => s.score.weakness).length} of ${weak.length}`],
    ['Canned fallbacks', `${count((s) => s.answer.source !== 'ai')}`],
    ['Strong requests per question', (strong / Math.max(1, scored.length)).toFixed(2)],
    ['Median time', `${(median(scored.map((s) => s.answer.ms)) / 1000).toFixed(1)} s`],
  ];
  const misses = scored
    .filter((s) => !s.score.correct || s.score.weakness === false || !s.score.position)
    .map(({ answer, score: s }) => {
      const why = [
        ...(s.answered ? s.missed : [`not answered (${answer.cause ?? 'unknown'})`]),
        ...(s.weakness === false ? ['weakness'] : []),
        ...(s.answered && !s.position ? ['position'] : []),
      ];
      return `- ${answer.id}.${answer.turn} ${answer.question}: ${why.join(', ')}`;
    });
  return [
    '| Measure | Result |',
    '|---|---|',
    ...rows.map(([a, b]) => `| ${a} | ${b} |`),
    '',
    ...(misses.length > 0 ? ['To read:', ...misses] : ['Nothing missed.']),
    '',
  ].join('\n');
}
