/**
 * Whether a written sentence may claim the figures it contains.
 *
 * Design position: a model that phrases precomputed evidence can go wrong in
 * one way review cannot catch: it writes a number nobody computed. So the rule
 * is mechanical. Every numeral in the candidate text must already appear in the
 * evidence the model was given. This is the SECOND gate (PLAN D9): the
 * placeholder validator is the primary one, and this runs on the rendered text.
 *
 * Two things it deliberately does not call invention, because rejecting either
 * throws away correct prose:
 *
 * - Formatting. 9925961.5 written "9,925,961.50", "9.93m" or "9.9 million" is
 *   one claim in several renderings; matching numerals as strings would call
 *   most of them inventions.
 * - Rounding. A figure written to N decimals is supported when a given value
 *   rounds to it at N decimals, checked numerically so it holds at any
 *   precision and for either tie-breaking rule.
 *
 * What it still refuses is arithmetic: a model handed a part and a whole may
 * not write the ratio. That is a new figure, and figures are computed before
 * the model runs. When a share belongs in a sentence it belongs in the payload.
 *
 * Blind spot, by design: it cannot see misattribution (a real number attached
 * to the wrong player). Placeholders bind value to entity; this check does not.
 */
import { TUNABLES } from '@scoutlens/shared';

/** Any run of digits with separators, so `1,234.50` is one token, not three. */
const NUMBER_PATTERN = /\d+(?:[.,]\d+)*/g;

const ALWAYS_ALLOWED: ReadonlySet<string> = new Set(
  TUNABLES.grounding.alwaysAllowedIntegers.value.map(String),
);

/**
 * The numerals in a string, normalised so `1,234.0` and `1234` match.
 * A model given 1234.0 writes "1,234"; treating those as different numbers
 * rejects correct prose.
 */
export function digits(text: string): Set<string> {
  const out = new Set<string>();
  for (const match of (text ?? '').matchAll(NUMBER_PATTERN)) {
    const cleaned = match[0].replaceAll(',', '');
    out.add(cleaned);
    if (cleaned.endsWith('.0')) out.add(cleaned.slice(0, -2));
    if (cleaned.includes('.')) out.add(cleaned.split('.')[0] as string);
  }
  return out;
}

/** `token` as a number, or null when it is not a single number. */
export function asNumber(token: string): number | null {
  const parsed = Number(token.replaceAll(',', ''));
  return token.trim() === '' || Number.isNaN(parsed) ? null : parsed;
}

/**
 * The same value in every magnitude and unit convention prose may use. A card
 * holding 8770000 is quoted "8.77m"; a fraction is quoted as a percentage.
 */
function scaledForms(value: number): number[] {
  const forms = [value];
  const magnitude = Math.abs(value);
  for (const divisor of TUNABLES.grounding.scaleDivisors.value) {
    if (magnitude >= divisor) forms.push(value / divisor);
  }
  // Bounded to genuine fractions so this cannot turn an ordinary small number
  // into a licence for two more.
  if (magnitude > 0 && magnitude < 1) forms.push(value * 100);
  return forms;
}

/** Every way the same value is legitimately written in prose (fast string path). */
function renderings(value: number): Set<string> {
  const out = digits(String(value));
  for (const form of scaledForms(value)) {
    for (const places of TUNABLES.grounding.prosePlaces.value) {
      for (const token of digits(form.toFixed(places))) out.add(token);
    }
  }
  return out;
}

/** Walks a nested payload once, reporting each leaf as its numerals and/or its numeric value. */
function walk(value: unknown, onNumber: (n: number) => void, onString: (s: string) => void): void {
  if (value === null || value === undefined || typeof value === 'boolean') return;
  if (typeof value === 'number') {
    if (Number.isFinite(value)) onNumber(value);
    return;
  }
  if (typeof value === 'string') {
    onString(value);
    return;
  }
  if (Array.isArray(value) || value instanceof Set) {
    for (const item of value) walk(item, onNumber, onString);
    return;
  }
  if (value instanceof Map) {
    for (const [key, item] of value) {
      walk(key, onNumber, onString);
      walk(item, onNumber, onString);
    }
    return;
  }
  if (typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      onString(key);
      walk(item, onNumber, onString);
    }
    return;
  }
  onString(String(value));
}

/** Every numeral anywhere in a payload, including rescaled and rounded renderings of numbers. */
export function numbersIn(value: unknown): Set<string> {
  const found = new Set<string>();
  walk(
    value,
    (n) => renderings(n).forEach((t) => found.add(t)),
    (s) => digits(s).forEach((t) => found.add(t)),
  );
  return found;
}

/**
 * Every numeric leaf in a payload, including numbers inside its strings. The
 * rounding check needs the values themselves, not their renderings, so "13.8"
 * is recognised as a rendering of 13.7549 without enumerating precisions.
 */
export function valuesIn(value: unknown): Set<number> {
  const found = new Set<number>();
  walk(
    value,
    (n) => found.add(n),
    (s) => {
      for (const token of digits(s)) {
        const n = asNumber(token);
        if (n !== null) found.add(n);
      }
    },
  );
  return found;
}

/**
 * Whether `token` is some value rounded to its own precision. A number written
 * to N decimals is supported when a value sits within half a unit of the last
 * place, which is what "rounded to N places" means whichever way the writer
 * broke a tie. Scaled and percentage forms are checked too.
 */
export function supportsNumerically(token: string, values: Iterable<number>): boolean {
  const written = asNumber(token);
  if (written === null) return false;
  const fraction = token.split('.')[1] ?? '';
  const tolerance = 0.5 * 10 ** -fraction.length + TUNABLES.grounding.roundingEpsilon.value;
  for (const value of values) {
    for (const form of scaledForms(value)) {
      if (Math.abs(form - written) <= tolerance) return true;
    }
  }
  return false;
}

/**
 * The figures a model was shown: the only ones it may cite. Build one from
 * everything handed to the model. A corpus narrower than the prompt rejects the
 * model for quoting evidence it was given, which looks identical to a
 * hallucination in the logs.
 */
export class Corpus {
  private constructor(
    readonly tokens: ReadonlySet<string>,
    readonly values: ReadonlySet<number>,
  ) {}

  static of(...payloads: unknown[]): Corpus {
    const tokens = new Set<string>(ALWAYS_ALLOWED);
    const values = new Set<number>();
    for (const payload of payloads) {
      if (payload === null || payload === undefined) continue;
      if (payload instanceof Corpus) {
        payload.tokens.forEach((t) => tokens.add(t));
        payload.values.forEach((v) => values.add(v));
        continue;
      }
      numbersIn(payload).forEach((t) => tokens.add(t));
      valuesIn(payload).forEach((v) => values.add(v));
    }
    return new Corpus(tokens, values);
  }

  merge(...others: unknown[]): Corpus {
    return Corpus.of(this, ...others);
  }

  /** Numerals in `candidate` the evidence does not support. Empty means grounded; contents are what to log. */
  introduced(candidate: string): Set<string> {
    const unsupported = new Set<string>();
    for (const token of digits(candidate)) {
      if (this.tokens.has(token)) continue;
      if (this.values.size > 0 && supportsNumerically(token, this.values)) continue;
      unsupported.add(token);
    }
    return unsupported;
  }

  supports(candidate: string): boolean {
    return this.introduced(candidate).size === 0;
  }
}

/** Evidence-free corpus: only the always-allowed small integers pass. */
export const EMPTY_CORPUS: Corpus = Corpus.of();
