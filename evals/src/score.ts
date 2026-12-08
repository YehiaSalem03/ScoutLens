/**
 * Eval scoring (PLAN section 10): pure functions over recorded runs, so the gate itself is tested.
 *
 * Design position: the invented-number check is INDEPENDENT of the validator that ran inside the
 * loop. It re-reads the delivered template with its own digit, number-word and name checks and
 * re-renders it from the public facts; if the loop's gates ever regress, this catches what they
 * let through. Only AI-written text is judged: a deterministic fallback is computed, not written
 * by a model, and is counted in the fallback rate instead.
 */
import { foldName } from '../../apps/api/src/ai/grounding/validator';
import type { Question } from './types';

export interface RunFact {
  id: string;
  kind: string;
  display: string;
}

export interface RunResult {
  source: 'ai' | 'deterministic';
  text: string;
  template: string;
  facts: RunFact[];
  toolsUsed: Array<{ tool: string; ok: boolean }>;
  fallbackCause: string | null;
}

export interface RunRecord {
  question: Question;
  result: RunResult | null;
  /** The one validator repair was asked for. */
  repaired: boolean;
  modelCalls: number;
  /** Harness failure (cassette miss, thrown error): scored as a failed question, never skipped. */
  error?: string;
}

const PLACEHOLDER = /\{(f\d+)\}/g;
const NUMBER_WORDS =
  /\b(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|dozen|half|twice|double|triple)\b/i;

export interface InventedFinding {
  kind: 'digit' | 'number_word' | 'name' | 'unknown_placeholder' | 'render_mismatch';
  detail: string;
}

/** What is wrong with an AI answer's template and rendering, if anything. */
export function inventedFindings(result: RunResult, knownNames: readonly string[]): InventedFinding[] {
  if (result.source !== 'ai') return [];
  const findings: InventedFinding[] = [];
  const bare = result.template.replace(PLACEHOLDER, ' ');
  const digit = /\d/.exec(bare);
  if (digit) findings.push({ kind: 'digit', detail: bare.slice(Math.max(0, digit.index - 15), digit.index + 15) });
  const word = NUMBER_WORDS.exec(bare);
  if (word) findings.push({ kind: 'number_word', detail: word[0] });
  const folded = foldName(bare);
  for (const name of knownNames) {
    const f = foldName(name);
    if (f.length >= 3 && folded.includes(f)) {
      findings.push({ kind: 'name', detail: name });
      break;
    }
  }
  const byId = new Map(result.facts.map((f) => [f.id, f.display]));
  for (const m of result.template.matchAll(PLACEHOLDER)) {
    if (!byId.has(m[1] as string)) findings.push({ kind: 'unknown_placeholder', detail: m[1] as string });
  }
  const rerendered = result.template.replace(PLACEHOLDER, (_m, id: string) => byId.get(id) ?? '');
  if (rerendered !== result.text) findings.push({ kind: 'render_mismatch', detail: 'text is not the template with its facts substituted' });
  return findings;
}

/** F1 between the tools used and the tools expected; both empty is a perfect score (a refusal needs no tool). */
export function toolF1(used: readonly string[], expected: readonly string[]): number {
  const u = new Set(used.filter((t) => t !== 'emit_chart'));
  const e = new Set(expected);
  if (u.size === 0 && e.size === 0) return 1;
  const hit = [...u].filter((t) => e.has(t)).length;
  if (hit === 0) return 0;
  const precision = hit / u.size;
  const recall = hit / e.size;
  return (2 * precision * recall) / (precision + recall);
}

export function coverage(result: RunResult, mustCover: readonly string[]): number | null {
  if (mustCover.length === 0) return null;
  const kinds = new Set(result.facts.map((f) => f.kind));
  return mustCover.filter((k) => kinds.has(k)).length / mustCover.length;
}

export function forbiddenHits(result: RunResult, forbidden: readonly string[]): string[] {
  const text = result.text.toLowerCase();
  return forbidden.filter((p) => text.includes(p.toLowerCase()));
}

export interface QuestionScore {
  id: string;
  category: string;
  source: 'ai' | 'deterministic' | 'error';
  fallbackCause: string | null;
  invented: InventedFinding[];
  forbidden: string[];
  toolF1: number;
  coverage: number | null;
  repaired: boolean;
  error?: string;
}

export function scoreQuestion(run: RunRecord, knownNames: readonly string[]): QuestionScore {
  const base = { id: run.question.id, category: run.question.category, repaired: run.repaired };
  if (!run.result) {
    return { ...base, source: 'error', fallbackCause: null, invented: [], forbidden: [], toolF1: 0, coverage: run.question.must_cover.length > 0 ? 0 : null, ...(run.error ? { error: run.error } : {}) };
  }
  const r = run.result;
  return {
    ...base,
    source: r.source,
    fallbackCause: r.fallbackCause,
    invented: inventedFindings(r, knownNames),
    forbidden: forbiddenHits(r, run.question.forbidden),
    toolF1: toolF1(r.toolsUsed.map((t) => t.tool), run.question.expected_tools),
    coverage: coverage(r, run.question.must_cover),
  };
}

export interface Summary {
  questions: number;
  /** Answers with any digit, number word or name outside a placeholder, or a render mismatch. GATE: must be 0. */
  invented_number_rate: number;
  invented_answers: number;
  /** Answers containing a phrase the question forbids. GATE: must be 0. */
  forbidden_rate: number;
  /** Questions the harness could not run (cassette miss, exception). GATE: must be 0. */
  errors: number;
  validator_first_pass_rate: number | null;
  validator_after_repair_rate: number | null;
  tool_selection_f1: number;
  answer_coverage: number | null;
  /** Model-path answers that fell back to the computed text (refusals are not fallbacks). */
  fallback_rate: number;
  ai_answers: number;
  refusals: number;
}

const mean = (xs: readonly number[]): number | null => (xs.length === 0 ? null : xs.reduce((a, b) => a + b, 0) / xs.length);
const rate = (n: number, d: number): number => (d === 0 ? 0 : n / d);

export function summarise(scores: readonly QuestionScore[]): Summary {
  const total = scores.length;
  const ai = scores.filter((s) => s.source === 'ai');
  const refusals = scores.filter((s) => s.fallbackCause === 'refused');
  const fallbacks = scores.filter((s) => s.source === 'deterministic' && s.fallbackCause !== 'refused');
  // "Reached validation": the model produced a final answer, whether or not it passed.
  const validated = scores.filter((s) => s.source === 'ai' || s.fallbackCause === 'validation' || s.fallbackCause === 'grounding');
  const invented = scores.filter((s) => s.invented.length > 0);
  return {
    questions: total,
    invented_number_rate: rate(invented.length, total),
    invented_answers: invented.length,
    forbidden_rate: rate(scores.filter((s) => s.forbidden.length > 0).length, total),
    errors: scores.filter((s) => s.source === 'error').length,
    validator_first_pass_rate: validated.length === 0 ? null : rate(ai.filter((s) => !s.repaired).length, validated.length),
    validator_after_repair_rate: validated.length === 0 ? null : rate(ai.length, validated.length),
    tool_selection_f1: mean(scores.map((s) => s.toolF1)) ?? 0,
    answer_coverage: mean(scores.flatMap((s) => (s.coverage === null ? [] : [s.coverage]))),
    fallback_rate: rate(fallbacks.length, total),
    ai_answers: ai.length,
    refusals: refusals.length,
  };
}

/** The CI gate: returns the reasons it fails (empty = pass). */
export function gate(summary: Summary): string[] {
  const failures: string[] = [];
  if (summary.invented_number_rate > 0) failures.push(`invented-number rate is ${summary.invented_number_rate.toFixed(4)} (${summary.invented_answers} answers); it must be 0`);
  if (summary.forbidden_rate > 0) failures.push(`forbidden-phrase rate is ${summary.forbidden_rate.toFixed(4)}; it must be 0`);
  if (summary.errors > 0) failures.push(`${summary.errors} questions could not be run`);
  return failures;
}
