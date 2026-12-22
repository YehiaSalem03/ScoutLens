import { METRICS_CATALOG } from '@scoutlens/shared';
import { GLOSSARY } from '@/lib/glossary';

/**
 * Catalog metrics a casual reader would not know. Plain ones ("Assists", "Tackles won",
 * "Interceptions") get no (i): an icon on every label is noise that hides the ones that matter.
 */
const JARGON_METRIC_IDS: ReadonlySet<string> = new Set([
  'npxg',
  'xa',
  'xt_added',
  'key_passes',
  'progressive_passes',
  'progressive_carries',
  'box_touches',
  'pressures',
  'dribbled_past',
  'sca',
  'gca',
  'xg_chain',
  'xg_buildup',
  'counterpressures',
  'cut_backs',
  'switches',
]);

const norm = (t: string): string =>
  t
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Words a label adds to a term without changing it ("xG for", "xG against", "xG per 90"). */
const TAIL = /\s(for|against|per 90|total|difference|added)$/;

let index: Map<string, string> | undefined;

function buildIndex(): Map<string, string> {
  const byName = new Map<string, string>();
  const metricIds = new Set(METRICS_CATALOG.map((m) => m.id));
  const add = (name: string, key: string) => {
    const n = norm(name);
    if (n && !byName.has(n)) byName.set(n, key);
  };
  for (const [key, entry] of Object.entries(GLOSSARY)) {
    // A catalog metric without a hand-written name is not jargon, unless it is on the list.
    if (metricIds.has(key) && !JARGON_METRIC_IDS.has(key)) continue;
    add(key.replace(/_/g, ' '), key);
    add(entry.term, key);
    for (const alias of entry.aliases ?? []) add(alias, key);
  }
  for (const m of METRICS_CATALOG) if (JARGON_METRIC_IDS.has(m.id)) add(m.label, m.id);
  return byName;
}

/**
 * The glossary key a visible label names, by exact match on the term, an alias or a catalog
 * label; undefined when the label is plain English. Lets a shared table, tile or bar put an (i)
 * on its jargon labels without every call site naming the key.
 */
export function termForLabel(label: string): string | undefined {
  index ??= buildIndex();
  const n = norm(label);
  return index.get(n) ?? index.get(n.replace(TAIL, ''));
}

/** The glossary key behind each team stat id the API sends (hero tiles, style bars, the league table). */
export const TEAM_STAT_TERMS: Readonly<Record<string, string>> = {
  xpts: 'xpts',
  xg_for: 'xg',
  xg_against: 'xg',
  ppda: 'ppda',
  high_turnovers: 'high_turnover',
  high_turnover_shots: 'high_turnover',
  field_tilt: 'field_tilt',
  directness: 'directness',
  npxg_per_shot: 'npxg',
  xt_for: 'xt',
  set_piece_xg_share: 'xg',
};

/** Cards the shared `CARD_TERMS` leaves out: the title gets an (i) for these glossary keys. */
export const EXTRA_CARD_TERMS: Readonly<Record<string, string>> = {
  game_state: 'game_state',
  chances_created: 'key_pass',
  radar_overlay: 'percentile',
  metric_table: 'per90',
  compare_context: 'small_sample',
  shot_maps: 'xg',
  pass_map: 'progressive_pass',
};
