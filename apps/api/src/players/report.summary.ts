/**
 * Deterministic report summary.
 *
 * Design position: the report must read the same with the AI layer off, so its prose is built
 * from the header and the figures printed on the same page with fixed phrases, never generated.
 * A reader can check each claim against the page itself. An absent figure leaves the clause out;
 * a missing percentile is never replaced by a guess, and a figure whose range or minutes do not
 * back it is said to be less certain.
 */
import { displayName, ordinal, TUNABLES, type Card } from '@scoutlens/shared';
import type { PlayerHeader } from './players.schemas';
import { REPORT_PHRASES } from './report.catalog';
import { reportMode, type ReportMetrics, type ReportRow } from './report.metrics';

const POSITION_NAMES: Record<string, string> = {
  GK: 'goalkeeper',
  CB: 'centre-back',
  FB: 'full-back',
  DM_CM: 'central midfielder',
  AM_W: 'attacking midfielder or winger',
  ST: 'striker',
};

interface Highlight {
  label: string;
  percentile: number;
}

function picks(card: Card | null, direction: 'strength' | 'weakness'): Highlight[] {
  if (!card) return [];
  return card.kpis.flatMap((k) =>
    k.direction === direction && typeof k.label === 'string' && typeof k.percentile === 'number'
      ? [{ label: k.label, percentile: k.percentile }]
      : [],
  );
}

/** Lower-case the first letter for mid-sentence use, but leave metric acronyms such as "xA" alone. */
function midSentence(label: string): string {
  const [first = '', second = ''] = label;
  if (second !== '' && second === second.toUpperCase() && second !== second.toLowerCase()) {
    return label;
  }
  return first.toLowerCase() + label.slice(1);
}

function withArticle(noun: string): string {
  return `${/^[aeiou]/i.test(noun) ? 'an' : 'a'} ${noun}`;
}

function list(items: Highlight[]): string {
  return items
    .map((p) => `${midSentence(p.label)} (${ordinal(Math.round(p.percentile))} percentile)`)
    .join(', ');
}

export function buildReportSummary(header: PlayerHeader, highlights: Card | null): string[] {
  const where =
    [header.competition_name, header.season_name].filter(Boolean).join(' ') || header.comp_season;
  const role = header.position_group ? POSITION_NAMES[header.position_group] : null;
  const team = header.team_name ? ` for ${header.team_name}` : '';
  const sentences = [
    `${displayName(header)}${role ? ` is ${withArticle(role)}` : ' has no position group'}${team} in ${where}, with ${Math.round(header.minutes)} minutes in ${header.matches} matches.`,
  ];
  const strengths = picks(highlights, 'strength');
  const weaknesses = picks(highlights, 'weakness');
  if (strengths.length > 0)
    sentences.push(`Strengths against the position group: ${list(strengths)}.`);
  if (weaknesses.length > 0)
    sentences.push(`Weaknesses against the position group: ${list(weaknesses)}.`);
  if (strengths.length === 0 && weaknesses.length === 0) {
    sentences.push(
      highlights?.empty_reason ?? 'No strengths or weaknesses could be computed for this season.',
    );
  }
  return sentences;
}

export type SummaryPointId = 'type' | 'stands_out' | 'worry' | 'certainty';
export interface SummaryPoint {
  id: SummaryPointId;
  text: string;
}

export type SummaryHeader = Pick<
  PlayerHeader,
  'position_group' | 'role_label' | 'team_name' | 'age_at_start' | 'minutes' | 'matches'
>;

type Side = 'strength' | 'weakness';

interface Finding {
  row: ReportRow;
  phrase: string;
  supported: boolean;
}

const capitalise = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

const whole = (n: number): string => Math.round(n).toLocaleString('en-US');

const counted = (n: number, one: string, many = `${one}s`): string =>
  `${whole(n)} ${Math.round(n) === 1 ? one : many}`;

const hasRange = (row: ReportRow): boolean =>
  row.percentile_lo !== null && row.percentile_hi !== null;

/** Backed by its whole 80% range, or, with no range, by enough minutes to be steady. */
function isSupported(row: ReportRow, side: Side): boolean {
  if (row.percentile_lo === null || row.percentile_hi === null) return row.reliable === true;
  return side === 'strength' ? row.percentile_lo >= 50 : row.percentile_hi <= 50;
}

/** The best supported figures on one side, one per theme. */
function findings(rows: readonly ReportRow[], side: Side, limit: number): Finding[] {
  const P = TUNABLES.player;
  const candidates = rows.flatMap((row): Finding[] => {
    const phrase = REPORT_PHRASES[row.metric_id]?.[side];
    if (!phrase || row.percentile === null) return [];
    const named =
      side === 'strength'
        ? row.percentile >= P.highlightStrengthPercentile.value
        : row.percentile <= P.highlightWeaknessPercentile.value;
    return named ? [{ row, phrase, supported: isSupported(row, side) }] : [];
  });
  const sign = side === 'strength' ? -1 : 1;
  candidates.sort(
    (a, b) =>
      Number(b.supported) - Number(a.supported) ||
      sign * ((a.row.percentile as number) - (b.row.percentile as number)),
  );
  const themes = new Set<string>();
  return candidates
    .filter((c) => {
      if (themes.has(c.row.family)) return false;
      themes.add(c.row.family);
      return true;
    })
    .slice(0, limit);
}

/** "(about 93rd percentile, likely 66 to 100, less certain)" with only the parts that apply. */
function figure(row: ReportRow, word: boolean, lessCertain = false): string {
  const rank = `${row.estimated ? 'about ' : ''}${ordinal(Math.round(row.percentile as number))}`;
  const range =
    row.percentile_lo !== null && row.percentile_hi !== null
      ? `, likely ${Math.round(row.percentile_lo)} to ${Math.round(row.percentile_hi)}`
      : '';
  return `(${rank}${word ? ' percentile' : ''}${range}${lessCertain ? ', less certain' : ''})`;
}

/** The named figures as sentences, or as one "early signs" sentence for an estimated season. */
function named(items: readonly Finding[], early: boolean): string {
  if (early) {
    const parts = items.map((f) => `${f.phrase} ${figure(f.row, false, !f.supported)}`);
    const last = parts.pop() as string;
    return `Early signs only: ${parts.length ? `${parts.join(', ')} and ${last}` : last}.`;
  }
  return items
    .map((f, i) => `${capitalise(f.phrase)} ${figure(f.row, i === 0, !f.supported)}.`)
    .join(' ');
}

/** Percentile ranks that may be read as a level: goals prevented is mostly luck within a season. */
const figuresOf = (rows: readonly ReportRow[]): ReportRow[] =>
  rows.filter((r) => r.percentile !== null && r.metric_id !== 'gk_goals_prevented');

/** The figure furthest to one side, for a season where nothing is far enough to name. */
function extreme(rows: readonly ReportRow[], side: Side): ReportRow | undefined {
  const sign = side === 'strength' ? -1 : 1;
  return figuresOf(rows)
    .filter((r) => REPORT_PHRASES[r.metric_id]?.[side])
    .sort((a, b) => sign * ((a.percentile as number) - (b.percentile as number)))[0];
}

/** AM_W and ST only: goals far above what the chances were worth are unlikely to repeat. */
function goalsWarning(header: SummaryHeader, metrics: ReportMetrics): string | null {
  const { percentile, percentile_hi, goals, npxg } = metrics.goals;
  if (metrics.mode !== 'ranked') return null;
  if (header.position_group !== 'AM_W' && header.position_group !== 'ST') return null;
  if (percentile === null || percentile_hi === null || goals === null || npxg === null) return null;
  const high = TUNABLES.player.highlightStrengthPercentile.value;
  if (percentile < high || percentile <= percentile_hi || goals <= npxg) return null;
  return `Goals may not keep coming at this rate: ${whole(goals)} from ${npxg.toFixed(1)} expected.`;
}

function typeText(header: SummaryHeader, facts: ReportMetrics['facts'] | null): string {
  const group = header.position_group;
  const who = header.role_label ?? capitalise((group && POSITION_NAMES[group]) || 'player');
  const team = header.team_name ? ` at ${header.team_name}` : '';
  const age =
    header.age_at_start === null
      ? ''
      : `, ${Math.floor(header.age_at_start)} at the start of the season`;
  const scored =
    group === 'GK' || !facts
      ? []
      : [
          facts.np_goals === null ? null : counted(facts.np_goals, 'non-penalty goal'),
          facts.assists === null ? null : counted(facts.assists, 'assist'),
        ].filter((p): p is string => p !== null);
  const goals = scored.length ? `, with ${scored.join(' and ')}` : '';
  const minBar = TUNABLES.metrics.minMinutesLeague.value;
  const noRole =
    !header.role_label && header.minutes < minBar
      ? ` Roles are only given from ${whole(minBar)} minutes.`
      : '';
  const played = `${counted(header.minutes, 'minute')} in ${counted(header.matches, 'match', 'matches')}`;
  return `${who}${team}${age}. ${played}${goals}.${noRole}`;
}

const figureCount = (n: number): string =>
  n === 1 ? 'the one figure' : n === 2 ? 'both figures' : `all ${n} figures`;

/** What the ranges of the named figures add to "Good"; only claimed when each one has a range. */
function rangeTail(strengths: readonly Finding[], weaknesses: readonly Finding[]): string {
  const ranged = (xs: readonly Finding[]) => xs.length > 0 && xs.every((f) => hasRange(f.row));
  const claim = (n: number, one: string, many: string, half: string): string => {
    const subject =
      n === 1 ? `the ${one} named stays` : `${n === 2 ? 'both' : `all ${n}`} ${many} stay`;
    return `, and ${subject} in the ${half} half across ${n === 1 ? 'its' : 'their'} whole range`;
  };
  if (ranged(strengths) && ranged(weaknesses)) {
    return ', and every strength and weakness named stays on its side of halfway across its whole range';
  }
  if (ranged(strengths)) return claim(strengths.length, 'strength', 'strengths', 'top');
  if (ranged(weaknesses)) return claim(weaknesses.length, 'weakness', 'weaknesses', 'bottom');
  return '';
}

function rankedCertainty(
  minutes: number,
  figures: readonly ReportRow[],
  strengths: readonly Finding[],
  weaknesses: readonly Finding[],
): string {
  const noisy = figures.filter((r) => r.noisy).length;
  const unsure = [...strengths, ...weaknesses].filter((f) => !f.supported).length;
  if (noisy === 0 && unsure === 0) {
    const steady = figures.every((r) => r.reliable === true)
      ? `is enough for ${figureCount(figures.length)} to be steady`
      : 'played, and no figure is marked as needing more';
    return `Good. ${counted(minutes, 'minute')} ${steady}${rangeTail(strengths, weaknesses)}.`;
  }
  const fails = [
    noisy === 0
      ? null
      : `${noisy} of the ${figures.length} figures ${noisy === 1 ? 'needs' : 'need'} more minutes to be steady`,
    unsure === 0
      ? null
      : `${unsure} ${unsure === 1 ? 'point named above is' : 'points named above are'} less certain`,
  ].filter((p): p is string => p !== null);
  return `Fair. ${counted(minutes, 'minute')} is enough for a published rank, but ${fails.join(' and ')}.`;
}

/** The three points that rest on the figures. */
function judgement(header: SummaryHeader, metrics: ReportMetrics | null): [string, string, string] {
  if (!metrics) {
    return [
      'The figures could not be read, so no strength is named.',
      'The figures could not be read, so no weakness is named.',
      'Too little to judge. The figures could not be read.',
    ];
  }
  const under = (bar: number) => `${counted(header.minutes, 'minute')} is under the ${whole(bar)}`;
  if (reportMode(header.minutes) === 'totals') {
    const needed = under(TUNABLES.shrinkage.minMinutes.value);
    return [
      `There is not enough football to rank: ${needed} needed for an estimate, so no strength is named.`,
      'There is not enough football to rank, so no weakness is named.',
      `Too little to judge. ${needed} needed for an estimate, so the page lists season totals only.`,
    ];
  }
  const figures = figuresOf(metrics.rows);
  if (figures.length === 0) {
    return [
      'No figure can be ranked against the position group, so no strength is named.',
      'No figure can be ranked against the position group, so no weakness is named.',
      'Too little to judge. No figure has a rank to stand on.',
    ];
  }
  const early = metrics.mode === 'estimated';
  const count = TUNABLES.player.highlightCount.value;
  const strengths = findings(metrics.rows, 'strength', count);
  const warning = goalsWarning(header, metrics);
  const weaknesses = findings(metrics.rows, 'weakness', warning ? count - 1 : count);

  const noisy = figures.filter((r) => r.noisy).length;
  const nothing = (side: Side, lead: string): string => {
    const row = extreme(metrics.rows, side);
    if (!row) return `${lead}.`;
    const which = side === 'strength' ? 'highest' : 'lowest';
    return `${lead}. The ${which} is ${midSentence(row.label)} ${figure(row, !hasRange(row))}.`;
  };

  const standsOut = strengths.length
    ? named(strengths, early)
    : nothing('strength', 'Nothing ranks in the top quarter');
  const worries = [weaknesses.length ? named(weaknesses, early) : null, warning].filter(
    (p): p is string => p !== null,
  );
  const worry = worries.length
    ? worries.join(' ')
    : early && noisy > 0
      ? `Nothing here is in the bottom quarter, but ${noisy} of the ${figures.length} figures ${noisy === 1 ? 'needs' : 'need'} more minutes to be steady.`
      : nothing('weakness', 'Nothing here ranks in the bottom quarter');
  const certainty = early
    ? `Low. ${under(TUNABLES.metrics.minMinutesLeague.value)} needed for a published rank, so each figure is an estimate pulled toward the position average.`
    : rankedCertainty(header.minutes, figures, strengths, weaknesses);
  return [standsOut, worry, certainty];
}

/** Always four points, in this order. `metrics` is null when the figures could not be read. */
export function buildSummaryPoints(
  header: SummaryHeader,
  metrics: ReportMetrics | null,
): SummaryPoint[] {
  const [standsOut, worry, certainty] = judgement(header, metrics);
  const luck =
    header.position_group === 'GK'
      ? ' Goals prevented is shown, but one season cannot separate it from luck.'
      : '';
  return [
    { id: 'type', text: typeText(header, metrics?.facts ?? null) },
    { id: 'stands_out', text: standsOut },
    { id: 'worry', text: worry },
    { id: 'certainty', text: `${certainty}${luck}` },
  ];
}
