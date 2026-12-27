/**
 * Checks a freely written answer against the figures it cites.
 *
 * Design position: the model may word things as it likes, so everything that can be wrong is read
 * back out of the prose. Each number belongs to the citation that follows it, not to any citation
 * on the line, which is what catches two players' figures swapped. Each problem is tied to its
 * line, so one bad bullet can be dropped without losing the answer. The older `validate` still
 * guards card narration, where the model writes placeholders and never a figure.
 */
import type { Band, Fact } from '@scoutlens/shared';
import type { ToolEntity } from '../agent/agent-state';
import {
  placeAsRank,
  praiseAsCaution,
  ratingClaim,
  spelledNumber,
  unnamedPool,
  unprovenSuperlative,
  wrongMeasure,
  wrongScale,
  wrongSubject,
} from './cite-meaning';
import { splitCites } from './cites';
import { findForm, foldedName, nameForms, plainText, type NameForm } from './common-words';
import type { FactRegistry } from './facts';
import { findEvaluative } from './lexicon';
import type { KnownName } from './validator';

export type BlockType = 'verdict' | 'point' | 'caution' | 'next' | 'para';

export interface RawBlock {
  type: BlockType;
  /** The line without its list marker, emphasis or `Next:` label; citations kept. */
  text: string;
  /** The line as the model wrote it, so an answer can be put back together. */
  source: string;
}

export type ProblemCode =
  | 'empty'
  | 'format'
  | 'citation'
  | 'number'
  | 'sign'
  | 'subject'
  | 'measure'
  | 'superlative'
  | 'name'
  | 'judgement'
  | 'causal'
  | 'banned';

export interface Problem {
  /** Index into `parseAnswer`'s blocks; null when the whole answer is at fault. */
  block: number | null;
  code: ProblemCode;
  /** Written to be quoted back to the model. */
  message: string;
  excerpt?: string;
}

const BULLET = /^\s*(?:[-*•]|\d{1,2}[.)])\s+/;

export function parseAnswer(text: string): RawBlock[] {
  const blocks: RawBlock[] = [];
  for (const line of splitCites(text).normalize('NFC').split(/\r?\n/)) {
    if (!line.trim()) continue;
    // A light model sometimes writes the tool call it would like to make.
    if (/^\s*[a-z]+(?:_[a-z]+)+\(.*\)\s*$/.test(line)) continue;
    const bullet = BULLET.test(line);
    const body = line
      .replace(BULLET, '')
      .replace(/^\s*#+\s*/, '')
      .replace(/\*\*|__/g, '')
      .replace(/^\s*(?:watch|against)\s*:\s*(?=(?:watch|against)\s*:)/i, '')
      .trim();
    if (!body) continue;
    const last = blocks.at(-1);
    // A wrapped bullet continues on an indented line.
    if (!bullet && /^\s/.test(line) && (last?.type === 'point' || last?.type === 'caution')) {
      last.text += ` ${body}`;
      last.source += `\n${line}`;
      continue;
    }
    const next = /^next\s*:\s*/i.exec(body);
    let type: BlockType;
    if (next) type = 'next';
    else if (/^(?:watch|against)\b[^:]{0,20}:/i.test(body)) type = 'caution';
    else if (bullet) type = 'point';
    else type = blocks.length === 0 ? 'verdict' : 'para';
    blocks.push({ type, text: next ? body.slice(next[0].length) : body, source: line });
  }
  // The follow-up question, when its label was forgotten.
  const end = blocks.at(-1);
  if (end?.type === 'para' && blocks.length > 2 && /\?$/.test(end.text)) {
    end.type = 'next';
    end.source = `Next: ${end.source.trim()}`;
  }
  return blocks;
}

export interface WrittenNumber {
  start: number;
  end: number;
  /** As written, with any sign. */
  written: string;
  sign: '+' | '-' | null;
  /** The cited fact carrying this value; null when the number has none. */
  factId: string | null;
  /** The citations that follow it when none of them carries its value. */
  beside: string[];
}

export interface BoundLine {
  numbers: WrittenNumber[];
  citations: Array<{ start: number; end: number; id: string }>;
}

const blank = (text: string, pattern: RegExp): string =>
  text.replace(pattern, (m) => ' '.repeat(m.length));

const MONTHS =
  'January|February|March|April|May|June|July|August|September|October|November|December';

/** Digits that are not figures: rates' own units, formations, dates, seasons, shirt numbers. */
const NOT_FIGURES: RegExp[] = [
  /\bper[- ]90(?:\s+minutes)?\b|\/90\b|\b90[- ]minutes?\b/gi,
  /\b\d(?:-\d){2,4}\b/g,
  /\b(?:top|bottom)[- ]\d{1,2}\b/gi,
  /\b(?:out )?of 20\b(?!\s*(?:\[|goals|assists|points|shots|matches|games|minutes))/gi,
  new RegExp(`\\b\\d{1,2}(?:st|nd|rd|th)?(?: of)? (?:${MONTHS})\\b(?:,? 20\\d\\d)?`, 'g'),
  new RegExp(`\\b(?:${MONTHS}) (?:\\d{1,2}(?:st|nd|rd|th)?\\b)?(?:,? 20\\d\\d)?`, 'g'),
  /\b20[12]\d(?:\s*[/–-]\s*(?:20)?\d\d)?\b(?!\s*(?:\[|%|minutes|passes|touches|actions))/g,
  /\b(?:false|number|no\.|shirt)\s*\d{1,2}\b/gi,
  /\b(?:1st|2nd) half\b|\b(?:6|18)-yard\b|\b1[- ]?v[- ]?1\b/gi,
  /\bmatch(?:es)?\s+\d{1,2}\s*(?:-|–|to)\s*\d{1,2}(?:(?:,\s*and|,|\s+and)\s+\d{1,2}\s*(?:-|–|to)\s*\d{1,2})*\b/gi,
  /\b\d{1,2}-(?:match|game)\b|\bmatch\s+\d{1,2}\b/gi,
];

/** What makes a 6 or an 8 a count of something, and not the name of a midfield job. */
const COUNTED =
  '(?:of\\b|out of\\b|per\\b|percent\\b|to \\d|(?:(?:non-penalty|league|expected|more|clear) )?(?:goals?|assists?|points?|shots?|match(?:es)?|games?|wins?|draws?|defeats?|minutes?|tackles?|interceptions?|pass(?:es)?|dribbles?|clearances?|blocks?|recoveries|headers?|duels?|chances?|crosses|touches|players?|teams?|years?|yards?|rating|best|worst|top|most)\\b)';
const ROLE_END = `(?![\\p{L}\\p{N}]|[.,]\\d|-|\\s*(?:%|\\[f\\d)|\\s+${COUNTED})`;
/** "a 6", "6s", "(8)", "6 or 8". Read with the citations still in place: "a 6 [f1]" is a figure. */
const ROLE_NUMBERS: RegExp[] = [
  /(?<![\p{L}\p{N}.,+-])[68]s(?![\p{L}\p{N}])/gu,
  /\([68]\)(?!\s*\[f\d)/g,
  // Before the single role, which would take the first of a pair and leave the second.
  new RegExp(
    `(?<![\\p{L}\\p{N}.,])(?<!\\b(?:scored|has|had|have|made|with|won)\\s)(?:6 or (?:an? )?8|8 or (?:an? )?6)${ROLE_END}`,
    'giu',
  ),
  new RegExp(
    `(?<=\\b(?:a|an|the|as|this|that|another|either|natural|pure|holding|defensive|box-to-box|playmaking)\\s+)[68]${ROLE_END}`,
    'giu',
  ),
];
/** "77 out of 100": the scale of the number before it, unless something is counted. */
const OUT_OF_100 =
  /(?<=\d\s*)\bout of 100\b(?!\s+(?:passes|shots|goals|assists|points|matches|games|minutes|touches|actions|attempts|duels|dribbles|tackles|headers|chances|crosses|players)\b)/gi;

const AGE_IN_QUESTION =
  /\b(?:under|over|u|aged?|than)[- ]?(\d\d)(?:s\b|\b)|\b(\d\d)(?=[- ]year| or (?:under|younger|older)| and under)/gi;

/** An age the user gave may be repeated, but only where it reads as an age. */
function blankAges(text: string, question: string): string {
  let out = text;
  for (const m of question.matchAll(AGE_IN_QUESTION)) {
    const age = m[1] ?? m[2];
    out = blank(
      out,
      new RegExp(
        `(?<=\\b(?:under|over|u|aged?|than)[- ]?)${age}(?:s\\b|\\b)|\\b${age}(?=[- ]year| or (?:under|younger|older)| and under)`,
        'gi',
      ),
    );
  }
  return out;
}

const NUMBER =
  /(?<![\p{L}\p{N}_.,])(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|(?<![\p{L}\p{N}_.])\.\d+/gu;
const CITATION = /\[(f\d+)\]/g;

/** True when `value` rounds to what was written, ignoring the sign. */
function carries(written: string, value: number): boolean {
  const digits = written.replace(/[+\-−,]/g, '');
  const decimals = digits.split('.')[1]?.length ?? 0;
  return Math.abs(Math.abs(value) - Number(digits)) <= 0.5 * 10 ** -decimals + 1e-9;
}

/** "Last 5 matches" said as the label of a figure cited in the line says it: a span, not a figure. */
function isCitedSpan(line: string, n: WrittenNumber, labels: readonly string[]): boolean {
  const span = /\b(last|previous|first)\s+$/i.exec(line.slice(0, n.start))?.[1];
  if (!span || !/^\s+matches\b/i.test(line.slice(n.end))) return false;
  const words = `${span} ${n.written} matches`.toLowerCase();
  return labels.some((label) => label.toLowerCase().includes(words));
}

/** "4th of 36": the size of the pool, covered by a cited rank that is out of it. */
function isCitedPool(line: string, n: WrittenNumber, ranks: readonly string[]): boolean {
  if (!/\bof\s+(?:the\s+)?$/i.test(line.slice(0, n.start))) return false;
  return ranks.some((label) => label.includes(`rank of ${n.written} `));
}

/** Ties each number in one line to the citation that follows it. */
export function bindNumbers(line: string, registry: FactRegistry, question = ''): BoundLine {
  const citations = [...line.matchAll(CITATION)].map((m) => ({
    start: m.index,
    end: m.index + m[0].length,
    id: m[1] as string,
  }));
  let masked = line;
  for (const pattern of ROLE_NUMBERS) masked = blank(masked, pattern);
  masked = blank(masked, CITATION);
  for (const pattern of [...NOT_FIGURES, OUT_OF_100]) masked = blank(masked, pattern);
  masked = blankAges(masked, question);

  const numbers: WrittenNumber[] = [...masked.matchAll(NUMBER)].map((m) => {
    let start = m.index;
    // A dash between two figures is a score or a range; one after a space or bracket is a sign.
    const mark = line[start - 1] ?? '';
    const signed = /[+\-−]/.test(mark) && /^$|[\s(]/.test(line[start - 2] ?? '');
    if (signed) start -= 1;
    const end = m.index + m[0].length;
    const sign = signed ? (mark === '+' ? '+' : '-') : null;
    return { start, end, written: line.slice(start, end), sign, factId: null, beside: [] };
  });

  const groups: Array<{ start: number; end: number; ids: string[] }> = [];
  for (const c of citations) {
    const last = groups.at(-1);
    if (last && /^(?:[\s,;&]|and)*$/.test(line.slice(last.end, c.start))) {
      last.ids.push(c.id);
      last.end = c.end;
    } else groups.push({ start: c.start, end: c.end, ids: [c.id] });
  }

  let from = 0;
  for (const group of groups) {
    const pending = numbers.filter((n) => n.start >= from && n.end <= group.start);
    const free = group.ids.filter((id) => registry.has(id));
    for (const n of [...pending].reverse()) {
      const at = free.findIndex((id) => {
        const value = registry.get(id)?.value;
        return typeof value === 'number' && carries(n.written, value);
      });
      if (at !== -1) n.factId = free.splice(at, 1)[0] as string;
      else if (n === pending.at(-1)) n.beside = group.ids;
    }
    from = group.end;
  }
  const cited = citations.flatMap((c) => registry.get(c.id) ?? []);
  const labels = cited.map((f) => f.evidence.field);
  const ranks = cited
    .filter((f) => f.unit === 'rank' || f.unit === 'would rank')
    .map((f) => f.evidence.field);
  return {
    numbers: numbers.filter(
      (n) => n.factId !== null || !(isCitedSpan(line, n, labels) || isCitedPool(line, n, ranks)),
    ),
    citations,
  };
}

export interface NameReading {
  /** Every form a player or team the answer may mention can take. */
  allowed: NameForm[];
  /** Known players and teams nothing in the tool results or the question covers. */
  unknown: Array<{ name: string; forms: NameForm[] }>;
}

function readNames(
  entities: readonly ToolEntity[],
  names: readonly KnownName[],
  question: string,
): NameReading {
  const asked = plainText(question);
  const entityNames = new Set(entities.map((e) => foldedName(e.name)));
  const allowed: NameForm[] = entities.flatMap((e) => nameForms(e.name, [], e.kind === 'player'));
  const others: Array<{ name: string; forms: NameForm[] }> = [];
  for (const known of names) {
    if (known.kind === 'competition') continue;
    const forms = nameForms(known.name, known.aliases ?? [], known.kind === 'player');
    const covered = forms.some(
      (f) => (!f.surname && entityNames.has(f.text)) || findForm(asked, f, true).length > 0,
    );
    if (covered) allowed.push(...forms);
    else others.push({ name: known.name, forms });
  }
  // A surname shared with someone in the results is read as that player.
  const words = new Set(allowed.flatMap((f) => f.text.split(' ')));
  const unknown = others.map((o) => ({
    name: o.name,
    forms: o.forms.filter((f) => f.text.includes(' ') || !words.has(f.text)),
  }));
  return { allowed, unknown };
}

/** Removes the names that may be there, longest first, so what is left can be searched. */
function blankForms(plain: string, forms: readonly NameForm[]): string {
  let out = plain;
  for (const form of [...forms].sort((a, b) => b.text.length - a.text.length))
    for (const at of findForm(out, form))
      out = out.slice(0, at) + ' '.repeat(form.text.length) + out.slice(at + form.text.length);
  return out;
}

const CAUSAL =
  /\b(?:because|due to|caused|causes|causing|led to|leads to|leading to|as a result|thanks to|driven by|owing to)\b/i;
const BANNED =
  /\b(?:betting|bookmakers?|odds|accumulator|transfer fees?|fees?|wages?|salary|market value|guarantee[ds]?|sure to|bound to|certain to|will (?:definitely|certainly|surely))\b|[£€$]/i;
/** "on average" is a mean and "rather than elite" denies the word; neither is a judgement. */
const NOT_JUDGEMENTS =
  /\bon average\b|\baverage of\b|\b(?:league|position(?:al)?) average\b|\b(?:rather than|short of|not quite|not)\s+(?:an?\s+)?[\p{L}-]+/giu;

const FOR_WORDS =
  /\b(?:in (?:their|his) favou?r|added|adding|gained|gaining|saved|saving|spared|above|ahead of|more than expected|over-?perform(?:ed|ing|s)?|outperform(?:ed|ing|s)?|beat(?:ing|s|en)?)\b/i;
const AGAINST_WORDS =
  /\b(?:against (?:them|him)|cost(?:ing|s)?|lost|losing|below|behind|fewer than expected|under-?perform(?:ed|ing|s)?|trail(?:ed|ing|s)?|short of)\b/i;
const CLAUSE_END = /[,;:()]|\.\s|\s—\s|\b(?:but|while|whereas|though|although)\b/g;

/** The clause around a number, which is where the words giving its direction sit. */
function clauseOf(line: string, start: number, end: number): string {
  let from = 0;
  let to = line.length;
  for (const m of line.matchAll(CLAUSE_END)) {
    if (m.index < start) from = m.index + m[0].length;
    else if (m.index >= end) {
      to = m.index;
      break;
    }
  }
  return line.slice(from, to);
}

/** Only figures where plus is good and minus is bad can be read backwards in words. */
const isSignedMeasure = (fact: Fact): boolean =>
  fact.kind === 'cause' || /\bminus\b|goals prevented/i.test(fact.evidence.field);

function wrongSign(line: string, n: WrittenNumber, fact: Fact): string | null {
  const value = fact.value as number;
  if ((n.sign === '-' && value > 0) || (n.sign === '+' && value < 0))
    return `"${n.written}" has the wrong sign: [${fact.id}] is ${fact.display}.`;
  if (value === 0 || !isSignedMeasure(fact)) return null;
  const clause = clauseOf(line, n.start, n.end);
  const forThem = FOR_WORDS.test(clause);
  const againstThem = AGAINST_WORDS.test(clause);
  if (value < 0 ? !forThem || againstThem : !againstThem || forThem) return null;
  return `"${clause.trim()}" reads the wrong way round: [${fact.id}] is ${fact.display}, which is ${value < 0 ? 'against them' : 'in their favour'}.`;
}

function judge(
  prose: string,
  facts: readonly Fact[],
): Pick<Problem, 'code' | 'message' | 'excerpt'>[] {
  const out: Pick<Problem, 'code' | 'message' | 'excerpt'>[] = [];
  const bands = new Set(facts.flatMap((f): Band[] => (f.band ? [f.band] : [])));
  const hit = findEvaluative(prose.replace(NOT_JUDGEMENTS, ' ')).find(
    (h) => !h.bands.some((b) => bands.has(b)),
  );
  if (hit)
    out.push({
      code: 'judgement',
      message: `"${hit.word}" is not backed by the label of any figure cited with it. Use the label beside the figure, or drop the word.`,
      excerpt: hit.word,
    });
  const causal = CAUSAL.exec(prose);
  if (causal && !facts.some((f) => f.kind === 'cause'))
    out.push({
      code: 'causal',
      message: `"${causal[0]}" gives a reason, and no driver figure is cited with it. State the figures without a cause.`,
      excerpt: causal[0],
    });
  return out;
}

export function checkAnswer(
  text: string,
  registry: FactRegistry,
  entities: readonly ToolEntity[],
  names: readonly KnownName[],
  question: string,
): Problem[] {
  const blocks = parseAnswer(text);
  if (blocks.length === 0) return [{ block: null, code: 'empty', message: 'The answer is empty.' }];
  const problems: Problem[] = [];
  if (blocks[0]?.type !== 'verdict')
    problems.push({
      block: null,
      code: 'format',
      message: 'Start with the answer itself on its own line, in bold, not with a bullet.',
    });

  const factsIn = (line: string): Fact[] =>
    [...line.matchAll(CITATION)].flatMap((m) => registry.get(m[1] as string) ?? []);
  const everyFact = blocks.flatMap((b) => factsIn(b.text));
  const reading = readNames(entities, names, question);

  blocks.forEach((block, i) => {
    const add = (code: ProblemCode, message: string, excerpt?: string) =>
      problems.push({ block: i, code, message, ...(excerpt ? { excerpt } : {}) });
    const line = block.text;
    const bound = bindNumbers(line, registry, question);

    for (const { id } of bound.citations)
      if (!registry.has(id)) add('citation', `Citation [${id}] does not exist.`, id);
    const stray = /\bf\d+\b|[{}]/.exec(line.replace(CITATION, ' '));
    if (stray) add('citation', `Write citations as [f1]; found "${stray[0]}".`, stray[0]);

    for (const n of bound.numbers) {
      const fact = n.factId === null ? undefined : registry.get(n.factId);
      if (fact) {
        const wrong = wrongSign(line, n, fact);
        if (wrong) add('sign', wrong, n.written);
        const misused =
          wrongScale(line, n.start, n.end, fact) ??
          wrongMeasure(line, n.end, fact) ??
          wrongSubject(line, n.start, fact, entities);
        if (misused) add(misused.code, misused.message, misused.excerpt);
        continue;
      }
      const cited = n.beside.flatMap((id) => registry.get(id) ?? []);
      add(
        'number',
        cited.length > 0
          ? `"${n.written}" does not match the figure cited beside it: ${cited
              .map((f) => `[${f.id}] is ${f.display} (${f.evidence.field})`)
              .join(', ')}.`
          : `"${n.written}" has no citation after it that carries that value.`,
        n.written,
      );
    }

    const field = /\b[a-z]+(?:_[a-z0-9]+)+\b/.exec(line);
    if (field) add('format', `Write "${field[0]}" in ordinary words.`, field[0]);
    const spelled = spelledNumber(line);
    if (spelled) add(spelled.code, spelled.message, spelled.excerpt);

    const plain = blankForms(plainText(line.replace(CITATION, ' ')), reading.allowed);
    const seen = new Set<string>();
    for (const other of reading.unknown) {
      const form = other.forms.find((f) => findForm(plain, f).length > 0);
      if (!form || seen.has(form.text)) continue;
      seen.add(form.text);
      add('name', `"${other.name}" is not in the tool results.`, form.text);
    }

    const banned = BANNED.exec(plain);
    if (banned) add('banned', `Remove the betting, money or certainty wording "${banned[0]}".`);

    // A follow-up question claims nothing. The verdict sums up, so it may lean on any cited fact.
    if (block.type === 'next') return;
    const facts = block.type === 'verdict' ? everyFact : factsIn(line);
    const superlative = unprovenSuperlative(line, facts);
    if (superlative) add(superlative.code, superlative.message, superlative.excerpt);
    const place = placeAsRank(line, factsIn(line));
    if (place) add(place.code, place.message, place.excerpt);
    const pool = unnamedPool(line, factsIn(line));
    if (pool) add(pool.code, pool.message, pool.excerpt);
    const claim = ratingClaim(line);
    if (claim) add(claim.code, claim.message, claim.excerpt);
    const praise = block.type === 'caution' ? praiseAsCaution(line, factsIn(line)) : null;
    if (praise) add(praise.code, praise.message, praise.excerpt);
    for (const p of judge(plain, facts)) problems.push({ block: i, ...p });
  });
  return problems;
}
