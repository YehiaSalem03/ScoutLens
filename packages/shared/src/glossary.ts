/**
 * Plain-English definitions for every term a scout might trip over. Metric entries are
 * generated from the shared metrics catalog (label, unit, polarity and its provenance), so a
 * metric added to the catalog gets a glossary entry, and the "which way is good" wording can
 * never drift from the polarity the highlights actually use. Hand-written entries cover the
 * jargon that is not a catalog metric (PPDA, xPts, per 90, percentile, ...). It lives in shared so
 * the web (info icons) and the API (the Scout Desk's define_term tool) read the same text.
 */
import { METRICS_CATALOG, type MetricDef } from './metrics-catalog';

export interface GlossaryEntry {
  /** The term as a reader sees it, e.g. "xG". */
  term: string;
  /** One or two sentences, plain English. */
  short: string;
  /** Other ways a reader or the Scout Desk might name it ("expected goals", "xg difference"). */
  aliases?: readonly string[];
}

const TERMS: Record<string, GlossaryEntry> = {
  xg: {
    term: 'xG',
    aliases: ['expected goals'],
    short:
      'Expected goals: the chance, from 0 to 1, that a shot scores, based on where and how it was taken. Higher means better chances.',
  },
  npxg: {
    term: 'npxG',
    aliases: ['non-penalty expected goals', 'non penalty xg'],
    short:
      'Non-penalty expected goals: xG without penalties, so it reflects chances created in open play.',
  },
  xa: {
    term: 'xA',
    aliases: ['expected assists'],
    short:
      "Expected assists: the xG of the shots a player's passes created, whether or not the shooter scored.",
  },
  xt: {
    term: 'xT',
    aliases: ['expected threat', 'threat created'],
    short:
      'Expected threat: how much a pass or carry raised the chance of scoring soon, from where the ball started to where it ended.',
  },
  ppda: {
    term: 'PPDA',
    aliases: ['passes allowed per defensive action', 'pressing'],
    short:
      'Passes allowed per defensive action: how many passes the opponent makes before the team wins the ball back. Lower means more pressing.',
  },
  high_turnover: {
    term: 'high turnover',
    aliases: ['high turnovers', 'ball won high'],
    short:
      "A possession the team wins in open play 40 m or less from the opponent's goal: the payoff of pressing high. Those that end in a shot are the ones that hurt.",
  },
  xpts: {
    term: 'xPts',
    aliases: ['expected points'],
    short:
      'Expected points: the points a team would typically earn from the chances it created and allowed in each match. Compare with actual points to see over- or under-performance.',
  },
  xgd: {
    term: 'xGD',
    aliases: ['xg difference', 'expected goal difference'],
    short:
      'Expected goal difference: xG created minus xG conceded. A steadier guide to team quality than the actual goal difference.',
  },
  finishing: {
    term: 'finishing',
    aliases: ['finishing over or under expected'],
    short:
      'Goals scored minus the xG of the shots taken. Positive means the team scored more than its chances were worth, which is partly skill and partly luck.',
  },
  gk_opp_finishing: {
    term: 'goalkeeping and opposition finishing',
    aliases: ['goalkeeping and opposition finishing', 'goalkeeping', 'opposition finishing'],
    short:
      "The xG of the shots a team faced minus the goals it conceded from them. Positive means its goalkeeper saved more than expected or the opponents finished poorly, and the data can't tell the two apart.",
  },
  own_goals: {
    term: 'own goals',
    aliases: ['own goal'],
    short:
      "Goals put into a team's own net by one of its players. They count for the other team in the score.",
  },
  momentum: {
    term: 'momentum',
    short:
      'A rolling five-minute total of expected threat (xT) for each team, so the side that is pushing hardest shows as the higher line. A dot marks a goal.',
  },
  small_sample: {
    term: 'small sample',
    aliases: ['small sample size', 'sample size'],
    short:
      'The player has not played enough minutes for this per-90 figure to be steady: a few actions could swing it a lot. The note says how many minutes are needed.',
  },
  luck_heavy: {
    term: 'luck-heavy',
    aliases: ['luck heavy', 'luck'],
    short:
      'Goals, assists and dribble success swing a lot by luck within one season, even over every minute. Lean on xG and xA, which are steadier.',
  },
  rating: {
    term: 'rating',
    aliases: ['match rating', 'player rating'],
    short:
      "ScoutLens's own match rating, from 3 to 10: it counts goals, chances, ball progression and defending, and needs at least 10 minutes played. It is not an official rating.",
  },
  position_rating: {
    term: 'position rating',
    aliases: ['centre-back rating', 'midfield rating', 'midfielder rating'],
    short:
      'A score out of 100 for centre-backs, 6s and 8s, from the stats that matter for the job, ranked against players of the same group. The weights are football judgement, and positioning cannot be seen in this data.',
  },
  big_chance: {
    term: 'big chance',
    aliases: ['big chances'],
    short:
      'A shot worth 0.3 xG or more: a clear opening that is expected to score about three times in ten.',
  },
  possession: {
    term: 'possession',
    aliases: ['share of passes', 'pass share'],
    short:
      "Each side's share of all passes in the match. It approximates who had the ball, not the time spent on it.",
  },
  key_pass: {
    term: 'key pass',
    aliases: ['key passes'],
    short: 'A pass that leads straight to a shot by a teammate.',
  },
  game_state: {
    term: 'game state',
    aliases: ['winning drawing losing'],
    short:
      'Whether the team is winning, drawing or losing at that moment. Players act differently when ahead or behind, so per-90 figures are split by state.',
  },
  formation: {
    term: 'formation',
    short:
      "The shape a team lines up in, written as defenders-midfielders-forwards, such as 4-4-2. ScoutLens draws each team's most-used starting formation.",
  },
  per90: {
    term: 'per 90',
    aliases: ['per 90 minutes', 'per90', 'per ninety'],
    short:
      'A total scaled to 90 minutes of playing time, so players with different minutes can be compared fairly.',
  },
  percentile: {
    term: 'percentile',
    aliases: ['percentiles'],
    short:
      'Where a value ranks among comparable players: 90 means better than 90% of them. Metrics where less is better are flipped so higher is always better.',
  },
  field_tilt: {
    term: 'field tilt',
    aliases: ['field tilt percentage'],
    short:
      "The share of a team's and its opponent's final-third passes that the team made. Above 50% means it spent more of the match attacking.",
  },
  directness: {
    term: 'directness',
    short:
      'How quickly a team moves the ball towards goal: the share of its passing distance that goes forward.',
  },
  speed_on_ball: {
    term: 'speed on the ball',
    aliases: ['pace on the ball', 'ball carrying speed'],
    short:
      'How quickly a player runs when he carries the ball over a longer stretch, ranked against players of his position. It says nothing about his top speed or his runs without the ball.',
  },
  progressive_pass: {
    term: 'progressive pass',
    short:
      "A completed pass that moves the ball clearly closer to the opponent's goal (at least 10 yards, or into the box).",
  },
  progressive_carry: {
    term: 'progressive carry',
    short: "A run with the ball that moves it clearly closer to the opponent's goal.",
  },
};

const POLARITY_TEXT: Record<MetricDef['polarity'], string> = {
  higher_better: 'Higher is better.',
  lower_better: 'Lower is better.',
  neutral: 'Neither high nor low is clearly good, so it is shown but never highlighted.',
};

/** The generated line for one catalog metric. */
export function metricGlossary(m: MetricDef): GlossaryEntry {
  const what =
    m.kind === 'rate'
      ? `${m.label}: a percentage of attempts.`
      : `${m.label}: counted per 90 minutes played.`;
  const base = TERMS[m.id];
  return {
    term: base?.term ?? m.label,
    short: [base?.short ?? what, POLARITY_TEXT[m.polarity], m.polarityProvenance].join(' '),
    ...(base?.aliases ? { aliases: base.aliases } : {}),
  };
}

function build(): Record<string, GlossaryEntry> {
  const all: Record<string, GlossaryEntry> = { ...TERMS };
  for (const m of METRICS_CATALOG) all[m.id] = metricGlossary(m);
  return all;
}

export const GLOSSARY: Readonly<Record<string, GlossaryEntry>> = build();

export function glossaryEntry(key: string): GlossaryEntry | undefined {
  return GLOSSARY[key];
}

/** Which glossary term explains a dashboard card (by card id), for its title hint. */
export const CARD_TERMS: Readonly<Record<string, string>> = {
  radar: 'percentile',
  key_metrics_table: 'per90',
  gd_bridge: 'xgd',
  xpts_by_match: 'xpts',
  points_left: 'xpts',
  team_style: 'ppda',
  team_pressing: 'high_turnover',
  xg_timeline: 'xg',
  shot_map: 'xg',
};

/** Lower case without accents or punctuation, so terms and labels compare. */
export const normalizeTerm = (t: string): string =>
  t
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const STOP = new Set([
  'what',
  'does',
  'is',
  'are',
  'the',
  'a',
  'an',
  'mean',
  'means',
  'of',
  'in',
  'to',
  'how',
  'do',
  'define',
  'definition',
  'explain',
  'about',
  'term',
  'and',
]);

/**
 * The glossary entry that best matches free text ("field tilt", "what does PPDA mean"), or
 * undefined. Matches the key, the term or an alias exactly first, then a name inside the text.
 */
export function lookupGlossary(text: string): { key: string; entry: GlossaryEntry } | undefined {
  const q = normalizeTerm(text);
  if (!q) return undefined;
  const names = (key: string, e: GlossaryEntry): string[] =>
    [key.replace(/_/g, ' '), e.term, ...(e.aliases ?? [])].map(normalizeTerm).filter(Boolean);
  const all = Object.entries(GLOSSARY);
  for (const [key, e] of all) if (names(key, e).includes(q)) return { key, entry: e };
  const padded = ` ${q} `;
  let best: { key: string; entry: GlossaryEntry; len: number } | undefined;
  for (const [key, e] of all) {
    for (const n of names(key, e)) {
      if (padded.includes(` ${n} `) && (!best || n.length > best.len))
        best = { key, entry: e, len: n.length };
    }
  }
  if (best) return { key: best.key, entry: best.entry };
  const words = q.split(' ').filter((w) => !STOP.has(w));
  if (words.length === 0) return undefined;
  for (const [key, e] of all) {
    const n = names(key, e).join(' ').split(' ');
    if (words.every((w) => n.includes(w))) return { key, entry: e };
  }
  return undefined;
}
