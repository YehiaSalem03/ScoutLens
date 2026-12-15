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
 * 9. evaluative words (strong, weak) without a fact whose band allows them
 * 10. trend words and comparatives that disagree with the cited facts' trend or order
 *
 * A second profile, `general`, checks a labelled "general football knowledge" answer (what a false
 * nine is, how an offside is judged). It has no facts to cite, so it drops the rules that need
 * them (placeholders, number words, causal words) and instead forbids what could pass as a data
 * claim: any corpus name, any digit that is not part of a formation string (4-3-3) or a role
 * number ("false 9"), and everything rules 6 and 7 already refuse (betting, fees, certainty).
 *
 * The validator reports every violation (not just the first) as a message the
 * repair prompt can quote back to the model. It never edits the text: edited
 * model text is text nobody wrote.
 */
import { TUNABLES, placeholderIds, PLACEHOLDER_PATTERN } from '@scoutlens/shared';
import type { FactRegistry } from './facts';
import { POLARITY_COMPARATIVES, RAW_COMPARATIVES, findEvaluative, findTrendWords } from './lexicon';

export type RuleNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;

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
  /**
   * Apply rules 9 and 10 (evaluative and trend words). Off by default: they need facts that carry a
   * band or trend, which card narration and Ask-why build and the chat tools do not yet.
   */
  readonly wordRules?: boolean;
  /** `general`: an answer with no facts behind it; see the file header. Default: grounded. */
  readonly profile?: 'grounded' | 'general';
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

/** The first known name written in `text`, or null. Used by the validator and to spot data questions. */
export function findKnownName(text: string, names: readonly KnownName[]): KnownName | null {
  const folded = foldName(text);
  for (const known of names) {
    const hit = nameForms(known).some((form) =>
      new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(form)}(?![\\p{L}\\p{N}])`, 'u').test(folded),
    );
    if (hit) return known;
  }
  return null;
}

/** Digits a general answer may use: formation strings (4-3-3) and role numbers ("false 9", "number 10"). */
const GENERAL_DIGITS_OK = /\b\d(?:-\d){1,4}\b|\b(?:false|number|no\.?|shirt)\s*\d{1,2}\b/gi;

export function validate(text: string, ctx: ValidationContext): ValidationResult {
  const general = ctx.profile === 'general';
  const violations: Violation[] = [];
  const maxChars = ctx.maxChars ?? TUNABLES.narration.maxChars.value;
  const maxSentences = ctx.maxSentences ?? TUNABLES.narration.maxSentences.value;
  const prose = stripPlaceholders(general ? text.replace(GENERAL_DIGITS_OK, ' ') : text);

  // Rule 1: no digits outside placeholders.
  const digitMatch = prose.match(/\d+(?:[.,]\d+)*/);
  if (digitMatch) {
    violations.push({
      rule: 1,
      message: general
        ? `A general football answer may not state figures; found "${digitMatch[0]}". Only formation strings such as 4-3-3 are allowed.`
        : `Digits are not allowed outside {fact_id} placeholders; found "${digitMatch[0]}". Refer to figures only by placeholder.`,
      excerpt: digitMatch[0],
    });
  }

  // Rule 2: no number words.
  const numberWord = general ? null : findNumberWord(prose);
  if (numberWord) {
    violations.push({
      rule: 2,
      message: `Number words are not allowed; found "${numberWord}". Use a {fact_id} placeholder or rephrase without a count.`,
      excerpt: numberWord,
    });
  }

  // Rule 3: every placeholder exists in this turn's registry.
  const unknown = [
    ...new Set(placeholderIds(text).filter((id) => general || !ctx.registry.has(id))),
  ];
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
    const causal = general ? null : CAUSAL_RE.exec(plain);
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

  // Rules 9 and 10 read words against the bands, trends and order the facts carry.
  for (const sentence of ctx.wordRules ? sentences : []) {
    violations.push(...checkBands(sentence, ctx.registry), ...checkTrends(sentence, ctx.registry));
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

const bandText = (band: string): string => band.replace('_', ' ');

/** "{f1} ... higher ... than ... {f2}": left operand, comparative word, right operand. */
const COMPARISON_RE = new RegExp(
  `\\{([^{}\\s]+)\\}[^{}]*?\\b(${[...RAW_COMPARATIVES, ...POLARITY_COMPARATIVES].join('|')})\\b[^{}]*?\\bthan\\b[^{}]*?\\{([^{}\\s]+)\\}`,
  'gi',
);

function citedFacts(sentence: string, registry: FactRegistry) {
  return placeholderIds(sentence).flatMap((id) => {
    const fact = registry.get(id);
    return fact ? [fact] : [];
  });
}

/** Rule 9: an evaluative word needs a cited fact whose band allows it. */
function checkBands(sentence: string, registry: FactRegistry): Violation[] {
  const hits = findEvaluative(stripPlaceholders(sentence));
  if (hits.length === 0) return [];
  const banded = citedFacts(sentence, registry).filter((f) => f.band !== undefined);
  for (const hit of hits) {
    if (banded.some((f) => f.band !== undefined && hit.bands.includes(f.band))) continue;
    return [
      {
        rule: 9,
        message:
          banded.length === 0
            ? `"${hit.word}" is a judgement, and this sentence cites no fact with a band. Cite a fact that has a band in the same sentence, or write the sentence without the judgement.`
            : `"${hit.word}" does not fit the cited facts: ${banded
                .map((f) => `{${f.id}} is ${bandText(f.band as string)}`)
                .join(', ')}. Use wording that matches the band, or drop the judgement.`,
        excerpt: hit.word,
      },
    ];
  }
  return [];
}

/** Rule 10: trend words must match a cited fact's trend, and comparatives must agree with the order. */
function checkTrends(sentence: string, registry: FactRegistry): Violation[] {
  const out: Violation[] = [];
  const cited = citedFacts(sentence, registry);
  const trended = cited.filter((f) => f.trend !== undefined);
  for (const hit of findTrendWords(stripPlaceholders(sentence))) {
    if (trended.some((f) => f.trend === hit.trend)) continue;
    out.push({
      rule: 10,
      message:
        trended.length === 0
          ? `"${hit.word}" describes a trend, and this sentence cites no fact with a trend. Cite a fact that has a trend, or leave the direction out.`
          : `"${hit.word}" says ${hit.trend}, but the cited facts say: ${trended.map((f) => `{${f.id}} is ${f.trend}`).join(', ')}. Match the trend.`,
      excerpt: hit.word,
    });
    break;
  }

  for (const m of sentence.matchAll(COMPARISON_RE)) {
    const word = (m[2] as string).toLowerCase();
    const left = registry.get(m[1] as string);
    const right = registry.get(m[3] as string);
    if (!left || !right || typeof left.value !== 'number' || typeof right.value !== 'number')
      continue;
    const higher = left.value > right.value;
    const lower = left.value < right.value;
    let ok: boolean;
    let why = '';
    if (word === 'better' || word === 'worse') {
      const polarity = left.polarity ?? right.polarity;
      if (polarity !== 'higher_better' && polarity !== 'lower_better') {
        out.push({
          rule: 10,
          message: `"${word}" compares {${left.id}} with {${right.id}}, but neither has a direction (higher or lower is better). Compare with a neutral word or cite a fact that has one.`,
          excerpt: word,
        });
        continue;
      }
      const leftIsBetter = polarity === 'higher_better' ? higher : lower;
      const leftIsWorse = polarity === 'higher_better' ? lower : higher;
      ok = word === 'better' ? leftIsBetter : leftIsWorse;
      why = polarity === 'higher_better' ? 'higher is better' : 'lower is better';
    } else if (['higher', 'more', 'greater', 'larger', 'bigger'].includes(word)) {
      ok = higher;
    } else {
      ok = lower;
    }
    if (ok) continue;
    out.push({
      rule: 10,
      message: `"${word}" has {${left.id}} and {${right.id}} the wrong way round${why ? ` (${why})` : ''}: {${left.id}} is ${higher ? 'above' : lower ? 'below' : 'equal to'} {${right.id}}.`,
      excerpt: word,
    });
  }
  return out;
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
