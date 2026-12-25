/**
 * Checks that a cited figure is used for what it measures.
 *
 * Design position: a number can be copied perfectly and still be a lie, because it was given to the
 * other player, called assists when it counts goals, or read as a percentage when it is a
 * percentile. The fact's own label says whose figure it is and of what, so the words round the
 * number are held to that. Each rule only speaks when the sentence plainly contradicts the label:
 * a missed doubt costs one odd sentence, a false alarm costs a good one.
 */
import type { Fact } from '@scoutlens/shared';
import type { ToolEntity } from '../agent/agent-state';
import { findForm, foldedName, nameForms, plainText } from './common-words';

export interface MeaningProblem {
  code: 'subject' | 'measure' | 'number' | 'superlative';
  message: string;
  excerpt?: string;
}

const CITATION = /\[f\d+\]/g;
const withoutCites = (line: string): string => line.replace(CITATION, (m) => ' '.repeat(m.length));

/** Words that bring a name in to be measured against, so what follows is about someone else. */
const COMPARED =
  /\b(?:unlike|than|like|versus|vs\.?|against|alongside|behind|ahead of|over|with|to|from|beats?|beating|tops?|edges?|passes|outscored|outscores)\s+$/i;

interface Mention {
  entity: ToolEntity;
  start: number;
  end: number;
}

function mentions(plain: string, entities: readonly ToolEntity[]): Mention[] {
  const found: Mention[] = [];
  for (const entity of entities)
    for (const form of nameForms(entity.name, [], entity.kind === 'player'))
      for (const start of findForm(plain, form))
        found.push({ entity, start, end: start + form.text.length });
  return found.sort((a, b) => a.start - b.start);
}

/** The players a figure's label names, or the teams when it names no player. */
function owners(fact: Fact, entities: readonly ToolEntity[]): ToolEntity[] {
  const label = plainText(fact.evidence.field);
  const named = entities.filter(
    (e) => findForm(label, { text: foldedName(e.name), surname: false }).length > 0,
  );
  const players = named.filter((e) => e.kind === 'player');
  return players.length > 0 ? players : named.filter((e) => e.kind === 'team');
}

/** Whose figure the sentence says it is, against whose it is. */
export function wrongSubject(
  line: string,
  at: number,
  fact: Fact,
  entities: readonly ToolEntity[],
): MeaningProblem | null {
  const own = owners(fact, entities);
  if (own.length === 0) return null;
  const isOwn = (e: ToolEntity) => own.some((o) => o.kind === e.kind && o.id === e.id);
  const plain = plainText(withoutCites(line));
  if (/\b(?:vs\.?|versus|than)\s+[+\-−]?$/i.test(plain.slice(0, at))) return null;
  const before = mentions(plain.slice(0, at), entities).filter(
    (m) => m.entity.kind === own[0]?.kind,
  );
  const last = before.at(-1);
  if (!last || isOwn(last.entity)) return null;
  // "Lukaku's 0.48" says whose it is, whoever else the line has named.
  const possessive = /^'s?\s/.test(plain.slice(last.end)) && at - last.end < 40;
  const named = before.some((m) => isOwn(m.entity));
  const compared = COMPARED.test(plain.slice(0, last.start));
  if (!possessive && (named || compared)) return null;
  return {
    code: 'subject',
    message: `[${fact.id}] is ${fact.evidence.field}, not a figure for ${last.entity.name}. Name whose figure it is.`,
    excerpt: last.entity.name,
  };
}

/** What a noun after a number claims, and the labels that bear it out. */
const NOUNS: ReadonlyArray<[noun: RegExp, label: RegExp]> = [
  [/^goals?$/i, /goal|xG|scor/i],
  [/^assists?$/i, /assist|\bxA\b/i],
  [/^points?$/i, /point/i],
  [/^shots?$/i, /shot/i],
  [/^(?:minutes?|mins)$/i, /minute/i],
  [/^wins?$/i, /win/i],
  [/^(?:tackles?)$/i, /tackle/i],
  [/^(?:interceptions?)$/i, /interception/i],
  [/^(?:dribbles?)$/i, /dribble/i],
  [/^xG$/i, /xG|expected goals/i],
  [/^xA$/i, /\bxA\b|expected assists/i],
];
/** Past one of these the noun belongs to something else: "0.11 xG per shot". */
const STOP =
  /^(?:per|from|of|in|and|to|at|for|on|with|but|while|than|as|by|over|across|among|after|before|out|within|through|despite|alongside|against|is|are|was)$/i;

export function wrongMeasure(line: string, end: number, fact: Fact): MeaningProblem | null {
  const label = `${fact.evidence.field} ${fact.unit ?? ''}`;
  const problem = (found: string): MeaningProblem => ({
    code: 'measure',
    message: `"${found}" is not what [${fact.id}] measures: it is ${fact.evidence.field}${fact.unit ? ` (${fact.unit})` : ''}.`,
    excerpt: found,
  });
  const after = withoutCites(line).slice(end);
  const isPercentile = fact.unit === 'percentile';
  const percent = /^\s*(?:%|per ?cent\b)/i.exec(after);
  if (percent) return fact.unit === '%' ? null : problem(percent[0].trim());

  const clause = after.replace(/^(?:st|nd|rd|th)\b/i, '').split(/[,;:.()]/)[0] ?? '';
  for (const word of clause.trim().split(/\s+/).slice(0, 4)) {
    if (/^percentiles?$/i.test(word)) return isPercentile ? null : problem(word);
    if (STOP.test(word)) return null;
    const noun = NOUNS.find(([pattern]) => pattern.test(word));
    if (noun) return !isPercentile && noun[1].test(label) ? null : problem(word);
  }
  return null;
}

/** A place in a filtered list, told as one in the league. */
export function placeAsRank(line: string, facts: readonly Fact[]): MeaningProblem | null {
  if (!facts.some((f) => f.unit === 'place') || facts.some((f) => f.unit === 'rank')) return null;
  const hit =
    /\b(?:1st|2nd|3rd|\d{1,2}th|first|second|third|place)\b[^.;:]{0,20}\bin the (?:league|division)\b/i.exec(
      withoutCites(line).replace(/\s+/g, ' '),
    );
  if (!hit) return null;
  return {
    code: 'superlative',
    message: `"${hit[0]}": that place is in the filtered list only. Say it without the league.`,
    excerpt: hit[0],
  };
}

const DRAWBACK =
  /\b(?:weak\w*|struggl\w*|poor\w*|lacks?|lacking|often|limited|loses?|losing|concern\w*|vulnerable|careless|wasteful|weakness)\b/i;

/** A caution that calls a good figure a fault: "loses the ball often" beside a strong percentile. */
export function praiseAsCaution(line: string, facts: readonly Fact[]): MeaningProblem | null {
  const banded = facts.filter((f) => f.band);
  const good = banded.every((f) => f.band === 'excellent' || f.band === 'good');
  if (banded.length === 0 || banded.length < facts.length || !good) return null;
  const hit = DRAWBACK.exec(withoutCites(line));
  if (!hit) return null;
  return {
    code: 'measure',
    message: `"${hit[0]}" is wrong: the evidence rates this figure as good. Choose a real drawback, or leave the caution out.`,
    excerpt: hit[0],
  };
}

const TENS = 'twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety';
const ONES = 'one|two|three|four|five|six|seven|eight|nine';
const TEENS =
  'ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|dozen|hundred';
/** Large numbers in words always count as figures; small ones only before something counted. */
const NUMBER_WORDS = new RegExp(
  `\\b(?:(?:${TENS})(?:-(?:${ONES}))?(?! (?:teams|clubs)\\b)|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|dozen|hundred|(?:${ONES}|${TEENS})(?= (?:non-penalty |league |expected )?(?:goals|assists|points|shots|wins|defeats|draws)\\b))\\b`,
  'i',
);

/** A figure spelled out, which would slip past every check on digits. */
export function spelledNumber(line: string): MeaningProblem | null {
  const hit = NUMBER_WORDS.exec(withoutCites(line));
  if (!hit) return null;
  return {
    code: 'number',
    message: `Write "${hit[0]}" in digits, with its citation, or leave it out.`,
    excerpt: hit[0],
  };
}

const TOP =
  '(?:best|most|highest|lowest|fewest|worst|biggest|largest|strongest|weakest|leading|top)';
const LEAGUE = '(?:league|division|premier league|competition)';
const SUPERLATIVE = new RegExp(
  `\\b${TOP}\\b[^.;:]{0,60}?\\b(?:in|of) (?:the|this) (?:whole |entire )?${LEAGUE}\\b|\\b${LEAGUE}'s (?:\\w+ )?${TOP}\\b|\\b${LEAGUE}-(?:high|low|best|leading)\\b`,
  'i',
);
/** "one of the best" and "second best" do not claim first place. */
const NOT_FIRST =
  /\b(?:one of|among|amongst|second|third|fourth|fifth|2nd|3rd|4th|5th|joint)\b[^.;:]{0,25}$/i;
/** Percentiles compare a position group, where first of about 35 strikers sits near the 98th. */
const TOP_PERCENTILE = 98;

export function unprovenSuperlative(line: string, facts: readonly Fact[]): MeaningProblem | null {
  const plain = plainText(withoutCites(line));
  const hit = SUPERLATIVE.exec(plain);
  if (!hit || NOT_FIRST.test(plain.slice(0, hit.index))) return null;
  const proven = facts.some((f) => {
    if (typeof f.value !== 'number') return false;
    if (f.unit === 'percentile')
      return f.value >= TOP_PERCENTILE || f.value <= 100 - TOP_PERCENTILE;
    // Last of 20 is as much a superlative as first.
    const size = Number(
      /rank of (\d+)|position of (\d+)/.exec(f.evidence.field)?.slice(1).find(Boolean),
    );
    return f.unit === 'rank' && (f.value === 1 || f.value === size);
  });
  if (proven) return null;
  return {
    code: 'superlative',
    message: `"${hit[0]}" needs a cited rank of 1 beside it. Cite the rank, or say it without claiming first place.`,
    excerpt: hit[0],
  };
}
