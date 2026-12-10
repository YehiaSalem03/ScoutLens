/**
 * Plain-English definitions for every term a scout might trip over. Metric entries are
 * generated from the shared metrics catalog (label, unit, polarity and its provenance), so a
 * metric added to the catalog gets a glossary entry, and the "which way is good" wording can
 * never drift from the polarity the highlights actually use. Hand-written entries cover the
 * jargon that is not a catalog metric (PPDA, xPts, per 90, percentile, ...).
 */
import { METRICS_CATALOG, type MetricDef } from '@scoutlens/shared';

export interface GlossaryEntry {
  /** The term as a reader sees it, e.g. "xG". */
  term: string;
  /** One or two sentences, plain English. */
  short: string;
}

const TERMS: Record<string, GlossaryEntry> = {
  xg: {
    term: 'xG',
    short:
      'Expected goals: the chance, from 0 to 1, that a shot scores, based on where and how it was taken. Higher means better chances.',
  },
  npxg: {
    term: 'npxG',
    short:
      'Non-penalty expected goals: xG without penalties, so it reflects chances created in open play.',
  },
  xa: {
    term: 'xA',
    short:
      "Expected assists: the xG of the shots a player's passes created, whether or not the shooter scored.",
  },
  xt: {
    term: 'xT',
    short:
      'Expected threat: how much a pass or carry raised the chance of scoring soon, from where the ball started to where it ended.',
  },
  ppda: {
    term: 'PPDA',
    short:
      'Passes allowed per defensive action: how many passes the opponent makes before the team wins the ball back. Lower means more pressing.',
  },
  xpts: {
    term: 'xPts',
    short:
      'Expected points: the points a team would typically earn from the chances it created and allowed in each match. Compare with actual points to see over- or under-performance.',
  },
  xgd: {
    term: 'xGD',
    short:
      'Expected goal difference: xG created minus xG conceded. A steadier guide to team quality than the actual goal difference.',
  },
  per90: {
    term: 'per 90',
    short:
      'A total scaled to 90 minutes of playing time, so players with different minutes can be compared fairly.',
  },
  percentile: {
    term: 'percentile',
    short:
      'Where a value ranks among comparable players: 90 means better than 90% of them. Metrics where less is better are flipped so higher is always better.',
  },
  field_tilt: {
    term: 'field tilt',
    short:
      "The share of a team's and its opponent's final-third passes that the team made. Above 50% means it spent more of the match attacking.",
  },
  directness: {
    term: 'directness',
    short:
      'How quickly a team moves the ball towards goal: the share of its passing distance that goes forward.',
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
  xg_timeline: 'xg',
  shot_map: 'xg',
};
