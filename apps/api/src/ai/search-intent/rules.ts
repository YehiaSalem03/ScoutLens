/**
 * The rules matcher behind "Matched without AI".
 *
 * Design position: when the AI is off, over quota or failing, a scout can still type the same
 * sentence and get the same kind of chips for the parts a fixed vocabulary can read: a preset's
 * name or a synonym, a position word, "under 24", "over 900 minutes", "young". Everything it does
 * not understand is handed back word for word, so the screen can say "Not in this data: ..."
 * instead of silently ignoring it. No number is ever invented: a number comes from the text, or from
 * the one tunable ("young").
 */
import { archetypeById, TUNABLES, type PositionGroupId } from '@scoutlens/shared';
import { groundIntent, type GroundedIntent, type RawIntent } from './grounding';

/** Words a phrase may be made of, singular, lower case, no hyphens. */
const ARCHETYPE_PHRASES: ReadonlyArray<readonly [string, readonly string[]]> = [
  [
    'ball-playing-centre-back',
    [
      'ball playing centre back',
      'ball playing center back',
      'ball playing defender',
      'ball playing cb',
      'ball playing centre half',
    ],
  ],
  [
    'creative-full-back',
    [
      'creative full back',
      'creative fullback',
      'attacking full back',
      'attacking fullback',
      'creative wing back',
      'creative wingback',
    ],
  ],
  [
    'press-resistant-midfielder',
    ['press resistant midfielder', 'press resistant', 'press proof midfielder'],
  ],
  [
    'ball-winning-midfielder',
    ['ball winning midfielder', 'ball winner', 'ball winning', 'midfield destroyer', 'destroyer'],
  ],
  [
    'ball-carrying-winger',
    ['ball carrying winger', 'ball carrier', 'ball carrying', 'direct winger'],
  ],
  ['poacher', ['poacher', 'fox in the box']],
  [
    'pressing-forward',
    ['pressing forward', 'pressing striker', 'high pressing striker', 'pressing'],
  ],
  [
    'aerial-stopper',
    [
      'aerial stopper',
      'aerial centre back',
      'aerial center back',
      'aerial defender',
      'aerially dominant centre back',
      'aerially dominant center back',
      'aerially dominant defender',
    ],
  ],
  [
    'defend-first-full-back',
    [
      'defend first full back',
      'defend first fullback',
      'defence first full back',
      'defensive full back',
      'defensive fullback',
      'defensive wing back',
      'defensive wingback',
    ],
  ],
  ['deep-playmaker', ['deep playmaker', 'deep lying playmaker', 'regista']],
  [
    'chance-creating-midfielder',
    [
      'chance creating midfielder',
      'chance creating central midfielder',
      'creative midfielder',
      'creative central midfielder',
    ],
  ],
  [
    'chance-creating-attacker',
    [
      'chance creating attacker',
      'chance creating winger',
      'chance creating attacking midfielder',
      'creative attacker',
      'creative winger',
      'creative attacking midfielder',
      'creative wide forward',
      'playmaking winger',
    ],
  ],
  [
    'goal-scoring-attacker',
    [
      'goal scoring attacker',
      'goalscoring attacker',
      'goal scoring winger',
      'goalscoring winger',
      'goal scoring attacking midfielder',
      'goal scoring wide forward',
      'inside forward',
    ],
  ],
  [
    'creative-striker',
    [
      'creative striker',
      'creative forward',
      'creative centre forward',
      'creative center forward',
      'chance creating striker',
      'chance creating forward',
      'false nine',
      'false 9',
    ],
  ],
];

const POSITION_PHRASES: ReadonlyArray<readonly [PositionGroupId, readonly string[]]> = [
  ['GK', ['goalkeeper', 'keeper', 'goalie', 'gk']],
  ['CB', ['centre back', 'center back', 'centre half', 'center half', 'cb']],
  ['FB', ['full back', 'fullback', 'wing back', 'wingback', 'right back', 'left back', 'fb']],
  ['AM_W', ['wide forward', 'wide midfielder', 'attacking midfielder', 'winger', 'wide man']],
  [
    'DM_CM',
    [
      'defensive midfielder',
      'central midfielder',
      'holding midfielder',
      'midfielder',
      'midfield',
      'dm',
      'cm',
    ],
  ],
  ['ST', ['centre forward', 'center forward', 'striker', 'forward', 'cf']],
];

const STOPWORDS = new Set([
  'a',
  'an',
  'the',
  'find',
  'me',
  'show',
  'get',
  'give',
  'list',
  'i',
  'want',
  'need',
  'looking',
  'look',
  'for',
  'who',
  'that',
  'is',
  'are',
  'with',
  'and',
  'or',
  'of',
  'in',
  'to',
  'from',
  'player',
  'someone',
  'anyone',
  'some',
  'any',
  'who',
  'please',
  'then',
]);

const MINUTE_WORDS = new Set(['minute', 'min', 'mins']);
const YEAR_WORDS = new Set(['year', 'yr', 'yrs', 'old', 'yo']);
const YOUNG_WORDS = new Set(['young', 'youngster', 'youth']);

const NUMBER_WORDS: Record<string, number> = {
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
};
const UNITS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
};

export interface RulesResult extends GroundedIntent {
  unsupported: string[];
}

interface Tok {
  /** Matching form: lower case, singular. */
  norm: string;
  /** As typed, for the "not in this data" line. */
  orig: string;
}

function tokenise(text: string): Tok[] {
  return text
    .replace(/[-‐-―_/]/g, ' ')
    .replace(/(\d),(\d{3})/g, '$1$2')
    .replace(/[^\p{L}\p{N}+\s]/gu, ' ')
    .split(/\s+/)
    .filter((t) => t !== '')
    .map((orig) => {
      const lower = orig.toLowerCase();
      const norm =
        lower.length > 3 && lower.endsWith('s') && !lower.endsWith('ss')
          ? lower.slice(0, -1)
          : lower;
      return { norm, orig };
    });
}

/** A number starting at token `i`: its value and how many tokens it spans, or null. */
function numberAt(toks: Tok[], i: number): { n: number; len: number } | null {
  const t = toks[i]?.norm ?? '';
  const digits = /^(\d+)\+?$/.exec(t);
  if (digits) return { n: Number(digits[1]), len: 1 };
  const base = NUMBER_WORDS[t];
  if (base === undefined) return null;
  const unit = base >= 20 ? UNITS[toks[i + 1]?.norm ?? ''] : undefined;
  return unit !== undefined ? { n: base + unit, len: 2 } : { n: base, len: 1 };
}

/** Marks a phrase's first unconsumed occurrence as used; returns where it started, or -1. */
function takePhrase(toks: Tok[], used: boolean[], phrase: string): number {
  const words = phrase.split(' ');
  for (let i = 0; i + words.length <= toks.length; i += 1) {
    if (words.every((w, k) => toks[i + k]?.norm === w && !used[i + k])) {
      for (let k = 0; k < words.length; k += 1) used[i + k] = true;
      return i;
    }
  }
  return -1;
}

function leftovers(toks: Tok[], used: boolean[]): string[] {
  const out: string[] = [];
  let run: Tok[] = [];
  const flush = () => {
    while (run.length > 0 && STOPWORDS.has((run[0] as Tok).norm)) run.shift();
    while (run.length > 0 && STOPWORDS.has((run[run.length - 1] as Tok).norm)) run.pop();
    if (run.length > 0) out.push(run.map((t) => t.orig).join(' '));
    run = [];
  };
  toks.forEach((t, i) => {
    if (used[i]) flush();
    else run.push(t);
  });
  flush();
  return out;
}

/** Maps a description to filters with fixed rules; what it cannot read comes back in `unsupported`. */
export function matchRules(text: string): RulesResult {
  const toks = tokenise(text);
  const used = toks.map(() => false);
  const raw: RawIntent = {
    pos: null,
    ageMin: null,
    ageMax: null,
    minMinutes: null,
    archetype: null,
    weights: [],
    min: [],
  };
  const extra: string[] = [];

  // Types first: "ball-playing centre-back" must not be read as the position "centre-back" alone.
  const candidates = ARCHETYPE_PHRASES.flatMap(([id, phrases]) =>
    phrases.map((p) => [id, p] as const),
  ).sort((a, b) => b[1].split(' ').length - a[1].split(' ').length);
  for (const [id, phrase] of candidates) {
    if (raw.archetype) break;
    if (takePhrase(toks, used, phrase) >= 0) raw.archetype = id;
  }

  const positions: Array<{ at: number; pos: PositionGroupId }> = [];
  const posCandidates = POSITION_PHRASES.flatMap(([pos, phrases]) =>
    phrases.map((p) => [pos, p] as const),
  ).sort((a, b) => b[1].split(' ').length - a[1].split(' ').length);
  for (const [pos, phrase] of posCandidates) {
    for (;;) {
      const at = takePhrase(toks, used, phrase);
      if (at < 0) break;
      positions.push({ at, pos });
    }
  }
  positions.sort((a, b) => a.at - b.at);
  const first = positions[0];
  if (first) {
    raw.pos = first.pos;
    const others = new Set(positions.map((p) => p.pos));
    others.delete(first.pos);
    if (others.size > 0)
      extra.push(`Search handles one position at a time, so only ${first.pos} was used.`);
  }

  // Numbers: ages and minutes, only where a word around them says which.
  for (let i = 0; i < toks.length; i += 1) {
    if (used[i]) continue;
    const num = numberAt(toks, i);
    if (!num) continue;
    const after = i + num.len;
    const prev1 = toks[i - 1]?.norm;
    const prev2 = toks[i - 2]?.norm;
    const next = toks[after]?.norm;
    const free = (k: number) => k >= 0 && !used[k];

    let dir: 'max' | 'min' | null = null;
    let inclusive = false;
    let qualifier: number[] = [];
    if (free(i - 1) && (prev1 === 'under' || prev1 === 'below')) {
      dir = 'max';
      qualifier = [i - 1];
    } else if (free(i - 1) && (prev1 === 'over' || prev1 === 'above')) {
      dir = 'min';
      qualifier = [i - 1];
    } else if (free(i - 1) && free(i - 2) && prev1 === 'than') {
      if (prev2 === 'younger' || prev2 === 'less' || prev2 === 'fewer') dir = 'max';
      if (prev2 === 'older' || prev2 === 'more') dir = 'min';
      qualifier = [i - 2, i - 1];
    } else if (free(i - 1) && free(i - 2) && prev1 === 'least' && prev2 === 'at') {
      dir = 'min';
      inclusive = true;
      qualifier = [i - 2, i - 1];
    } else if (free(i - 1) && (prev1 === 'minimum' || prev1 === 'min')) {
      dir = 'min';
      inclusive = true;
      qualifier = [i - 1];
    }
    if (dir === null) qualifier = [];

    const span = Array.from({ length: num.len }, (_, k) => i + k);
    const isMinutes = next !== undefined && MINUTE_WORDS.has(next) && !used[after];
    if (isMinutes) {
      // "over 900 minutes" is a floor; "under 900 minutes" is not something the search can do.
      if (dir === 'max') continue;
      raw.minMinutes = num.n;
      for (const k of [...qualifier, ...span, after]) used[k] = true;
      continue;
    }
    const isYears = next !== undefined && YEAR_WORDS.has(next) && !used[after];
    const aged = prev1 === 'aged' || prev1 === 'age';

    // A range: "between 20 and 24", "aged 19 to 23", "20 to 24 years old".
    const joiner = toks[after]?.norm;
    if (joiner === 'to' || joiner === 'and') {
      const hi = numberAt(toks, after + 1);
      const afterHi = after + 1 + (hi?.len ?? 0);
      const rangeCue =
        prev1 === 'between' || aged || (hi !== null && YEAR_WORDS.has(toks[afterHi]?.norm ?? ''));
      if (hi && rangeCue && hi.n >= num.n) {
        raw.ageMin = num.n;
        raw.ageMax = hi.n;
        const cue = prev1 === 'between' || aged ? [i - 1] : [];
        for (let k = i; k < afterHi; k += 1) used[k] = true;
        for (const k of cue) used[k] = true;
        if (YEAR_WORDS.has(toks[afterHi]?.norm ?? '')) used[afterHi] = true;
        continue;
      }
    }

    if (dir === null && !isYears && !aged) continue;
    if (dir === 'max') raw.ageMax = num.n - 1;
    else if (dir === 'min') raw.ageMin = inclusive ? num.n : num.n + 1;
    else raw.ageMin = raw.ageMax = num.n;
    for (const k of [...qualifier, ...span]) used[k] = true;
    if (aged) used[i - 1] = true;
    if (isYears) used[after] = true;
  }

  // "Young" is the one number the rules supply themselves, with its provenance in the tunable.
  let young = false;
  toks.forEach((t, i) => {
    if (!used[i] && YOUNG_WORDS.has(t.norm)) {
      used[i] = true;
      young = true;
    }
  });

  const grounded = groundIntent(raw, text);
  const notes = [...extra, ...grounded.notes];
  if (young && grounded.filters.ageMax === null) {
    const limit = TUNABLES.ai.searchIntentYoungAgeMax.value;
    grounded.filters.ageMax = limit;
    notes.push(
      `"Young" is read as ${limit} or under. Change the age chip if you mean something else.`,
    );
  }
  if (grounded.filters.archetype) {
    const preset = archetypeById(grounded.filters.archetype);
    if (preset) notes.push(`Started from the ${preset.label.toLowerCase()} type.`);
  }
  return { filters: grounded.filters, notes, unsupported: leftovers(toks, used) };
}
