/**
 * Deterministic report summary.
 *
 * Design position: the report must read the same with the AI layer off, so its prose is built
 * from the header and the `highlights` card with fixed templates, never generated. Every figure
 * in a sentence is copied from the card that is printed on the same page, so a reader can check
 * each claim against the page itself. An absent figure leaves the sentence out; a missing
 * percentile is never replaced by a guess.
 */
import { displayName, ordinal, type Card } from '@scoutlens/shared';
import type { PlayerHeader } from './players.schemas';

const POSITION_NAMES: Record<string, string> = {
  GK: 'goalkeeper',
  CB: 'centre-back',
  FB: 'full-back',
  DM_CM: 'central midfielder',
  AM_W: 'attacking midfielder or winger',
  ST: 'striker',
};

interface Pick {
  label: string;
  percentile: number;
}

function picks(card: Card | null, direction: 'strength' | 'weakness'): Pick[] {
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

function list(items: Pick[]): string {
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
