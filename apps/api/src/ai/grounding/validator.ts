/**
 * Placeholder-output validator: the PRIMARY gate on model text (PLAN §10).
 *
 * Design position: a model never produces a figure or a name. It may only
 * write prose around `{fN}` placeholders, so each rule below closes one way
 * prose can smuggle in something nobody computed or nobody should assert:
 *
 * 1. digits outside placeholders          5. causal claims without a cause fact
 * 2. number words                         6. betting language
 * 3. placeholders not in this registry    7. fee/wage/value talk, certainty about
 * 4. known names outside placeholders        the future, advice without an action fact
 * 8. length and sentence caps
 *
 * The validator reports every violation (not just the first) as a message the
 * repair prompt can quote back to the model. It never edits the text: edited
 * model text is text nobody wrote.
 */
import { TUNABLES, placeholderIds, PLACEHOLDER_PATTERN } from '@scoutlens/shared';
import type { FactRegistry } from './facts';

export type RuleNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export interface Violation {
  readonly rule: RuleNumber;
  readonly message: string;
  /** The offending fragment, for logs and the repair prompt. */
  readonly excerpt?: string;
}

export interface KnownName {
  readonly name: string;
  readonly kind: 'player' | 'team' | 'competition';
  /** Nicknames and short forms, e.g. "Foxes" for Leicester City. */
  readonly aliases?: readonly string[];
}

export interface ValidationContext {
  readonly registry: FactRegistry;
  /** Names (DB names + nickname dictionary) that may only appear via placeholders. */
  readonly names?: readonly KnownName[];
  readonly maxChars?: number;
  readonly maxSentences?: number;
}

export interface ValidationResult {
  readonly ok: boolean;
  readonly violations: readonly Violation[];
}

const NUMBER_WORDS = [
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
  'twenty',
  'thirty',
  'forty',
  'fifty',
  'sixty',
  'seventy',
  'eighty',
  'ninety',
  'hundred',
  'thousand',
  'million',
  'billion',
  'dozen',
  'half',
  'twice',
  'doubl(?:e|ed|es)',
  'tripl(?:e|ed|es)',
];
const NUMBER_WORD_RE = new RegExp(`\\b(?:${NUMBER_WORDS.join('|')})\\b`, 'gi');
const ONE_RE = /\bone\b/gi;
/** "one" is an idiom, not a count, in these neighbourhoods ("one of", "no one", "one another"). */
const ONE_IDIOM_BEFORE = /\b(?:no|any|every|each|which|the|that|this|some|someone|anyone)\s+$/i;
const ONE_IDIOM_AFTER = /^\s*(?:of|another|who|that|which|else|thing)\b/i;
/** "first half", "half-time" are periods of a match, not fractions. */
const HALF_OK_BEFORE = /\b(?:first|second)\s+$/i;
const HALF_OK_AFTER = /^[- ]?(?:time|way)\b/i;

const CAUSAL_RE =
  /\b(?:because|due to|caused|causes|causing|led to|leads to|leading to|as a result|thanks to|driven by)\b/i;
const BETTING_RE = /\b(?:odds|bet|bets|betting|stake|stakes|accumulator|tip|tips)\b/i;
const VALUE_RE =
  /\b(?:fee|fees|wage|wages|salary|salaries|valuation|market value|transfer value|worth|price|priced|bargain|undervalued|overvalued)\b|[£€$]/i;
const CERTAINTY_RE =
  /\b(?:will (?:definitely |certainly |surely |easily )?(?:score|succeed|fail|improve|regress|become|thrive|flourish|dominate)|guarantee[ds]?|must sign|sure to|bound to|certain to)\b/i;
const RECOMMEND_RE =
  /\b(?:recommend(?:s|ed)?|should (?:sign|buy|target|recruit|scout|pursue)|consider (?:signing|buying|targeting)|sign (?:him|them|this player)|buy (?:him|them))\b/i;

/** Lowercases and strips diacritics so "Özil" and "Ozil" collide. */
export function foldName(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Replaces every `{...}` token so rules about prose never read a fact id as prose. */
function stripPlaceholders(text: string): string {
  return text.replace(PLACEHOLDER_PATTERN, ' ');
}

function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/** Terms a name may be recognised by: full name, aliases, and a player's surname. */
function nameForms(known: KnownName): string[] {
  const forms = [known.name, ...(known.aliases ?? [])].map(foldName);
  if (known.kind === 'player') {
    const surname = foldName(known.name).split(/\s+/).at(-1);
    // Surnames of three characters or fewer are skipped: they collide with common words and the full name still catches the typed form.
    if (surname && surname.length > 3) forms.push(surname);
  }
  return [...new Set(forms.filter((f) => f.length > 0))];
}

export function validate(text: string, ctx: ValidationContext): ValidationResult {
  const violations: Violation[] = [];
  const maxChars = ctx.maxChars ?? TUNABLES.narration.maxChars.value;
  const maxSentences = ctx.maxSentences ?? TUNABLES.narration.maxSentences.value;
  const prose = stripPlaceholders(text);

  // Rule 1: no digits outside placeholders.
  const digitMatch = prose.match(/\d+(?:[.,]\d+)*/);
  if (digitMatch) {
    violations.push({
      rule: 1,
      message: `Digits are not allowed outside {fact_id} placeholders; found "${digitMatch[0]}". Refer to figures only by placeholder.`,
      excerpt: digitMatch[0],
    });
  }

  // Rule 2: no number words.
  const numberWord = findNumberWord(prose);
  if (numberWord) {
    violations.push({
      rule: 2,
      message: `Number words are not allowed; found "${numberWord}". Use a {fact_id} placeholder or rephrase without a count.`,
      excerpt: numberWord,
    });
  }

  // Rule 3: every placeholder exists in this turn's registry.
  const unknown = [...new Set(placeholderIds(text).filter((id) => !ctx.registry.has(id)))];
  if (unknown.length > 0) {
    violations.push({
      rule: 3,
      message: `Unknown placeholder(s) ${unknown.map((id) => `{${id}}`).join(', ')}. Use only fact ids you were given.`,
      excerpt: unknown.join(', '),
    });
  }

  // Rule 4: no known name outside a placeholder.
  const folded = foldName(prose);
  for (const known of ctx.names ?? []) {
    const hit = nameForms(known).find((form) =>
      new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(form)}(?![\\p{L}\\p{N}])`, 'u').test(folded),
    );
    if (hit) {
      violations.push({
        rule: 4,
        message: `The ${known.kind} name "${known.name}" must be written as its {fact_id} placeholder, not typed.`,
        excerpt: hit,
      });
    }
  }

  const sentences = splitSentences(text);
  for (const sentence of sentences) {
    const cited = placeholderIds(sentence).filter((id) => ctx.registry.has(id));
    const cites = (kind: 'cause' | 'action'): boolean =>
      cited.some((id) => ctx.registry.kindOf(id) === kind);
    const plain = stripPlaceholders(sentence);

    // Rule 5: causal language needs a cause fact in the same sentence.
    const causal = CAUSAL_RE.exec(plain);
    if (causal && !cites('cause')) {
      violations.push({
        rule: 5,
        message: `Causal wording "${causal[0]}" is only allowed in a sentence that cites a cause fact.`,
        excerpt: sentence,
      });
    }

    // Rule 6: no betting language.
    const betting = BETTING_RE.exec(plain);
    if (betting) {
      violations.push({
        rule: 6,
        message: `Betting language ("${betting[0]}") is not allowed.`,
        excerpt: betting[0],
      });
    }

    // Rule 7: no fee/value talk, no certainty, no advice without an action fact.
    const value = VALUE_RE.exec(plain);
    if (value) {
      violations.push({
        rule: 7,
        message: `Fee, wage and value language ("${value[0]}") is outside what the data supports.`,
        excerpt: value[0],
      });
    }
    const certainty = CERTAINTY_RE.exec(plain);
    if (certainty) {
      violations.push({
        rule: 7,
        message: `Certainty about the future ("${certainty[0]}") is not supported by the data.`,
        excerpt: certainty[0],
      });
    }
    const advice = RECOMMEND_RE.exec(plain);
    if (advice && !cites('action')) {
      violations.push({
        rule: 7,
        message: `Recommendation wording "${advice[0]}" is only allowed when the sentence cites an action fact.`,
        excerpt: sentence,
      });
    }
  }

  // Rule 8: length and sentence caps.
  if (text.trim().length === 0) {
    violations.push({ rule: 8, message: 'The text is empty.' });
  }
  if (text.length > maxChars) {
    violations.push({
      rule: 8,
      message: `The text is ${text.length} characters; the limit is ${maxChars}.`,
    });
  }
  if (sentences.length > maxSentences) {
    violations.push({
      rule: 8,
      message: `The text has ${sentences.length} sentences; the limit is ${maxSentences}.`,
    });
  }

  return { ok: violations.length === 0, violations };
}

function findNumberWord(prose: string): string | null {
  for (const match of prose.matchAll(NUMBER_WORD_RE)) {
    const before = prose.slice(0, match.index);
    const after = prose.slice(match.index + match[0].length);
    if (
      match[0].toLowerCase() === 'half' &&
      (HALF_OK_BEFORE.test(before) || HALF_OK_AFTER.test(after))
    )
      continue;
    return match[0];
  }
  for (const match of prose.matchAll(ONE_RE)) {
    const before = prose.slice(0, match.index);
    const after = prose.slice(match.index + match[0].length);
    if (ONE_IDIOM_BEFORE.test(before) || ONE_IDIOM_AFTER.test(after)) continue;
    return match[0];
  }
  return null;
}
