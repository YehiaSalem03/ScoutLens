/**
 * The tour's stops, worked out on the server from what Home has already fetched, so the tour never
 * names a player or a page that is not there. A missing piece drops its stop; with no opening stop,
 * or only one stop, there is no tour.
 */
import { shortName } from '@scoutlens/shared';
import type { SpotlightPlayer } from '@/components/home/spotlight-picks';
import type { LeagueStory } from '@/components/team/league-story';
import type { PlayerSearchRow } from '@/lib/api';
import { compareHref } from '@/lib/compare-params';
import { displayName } from '@/lib/format';
import { CASE_STUDY_PATH } from '@/lib/repo-url';

export type TourStopId = 'pitch' | 'headline' | 'player' | 'compare' | 'case';

/** Plain data: it crosses from the server to the client and is kept in storage. */
export interface TourStop {
  id: TourStopId;
  href: string;
  /** The names the stop's words are filled with. */
  names: string[];
  /** False when the player stop's player is not from the goals ranking. */
  fromRanking?: boolean;
}

export function buildTourStops({
  comp,
  hero,
  story,
  spotlight,
  rows,
  hasStudy,
}: {
  comp?: string | undefined;
  /** Whether Home has the live pitch, which draws the first spotlight player. */
  hero: boolean;
  story: LeagueStory | null;
  spotlight: readonly SpotlightPlayer[];
  /** The rows of Home's search table, the fallback when there is no spotlight. */
  rows: readonly PlayerSearchRow[];
  hasStudy: boolean;
}): TourStop[] {
  const top = spotlight[0]?.row;
  const first: TourStop | null =
    hero && top
      ? { id: 'pitch', href: '/', names: [displayName(top)] }
      : story
        ? { id: 'headline', href: '/', names: [story.over.row.name] }
        : null;
  if (!first) return [];
  const stops = [first];

  const seen = new Set<number>();
  const listed = rows.filter((r) => !seen.has(r.player_id) && !!seen.add(r.player_id));

  const player = top ?? listed[0];
  if (player) {
    stops.push({
      id: 'player',
      href: `/players/${player.player_id}?comp=${encodeURIComponent(player.comp_season)}`,
      names: [shortName(player)],
      fromRanking: top !== undefined,
    });
  }
  const compared = spotlight.length >= 2 ? spotlight.map((p) => p.row) : listed.slice(0, 3);
  if (compared.length >= 2) {
    stops.push({
      id: 'compare',
      href: compareHref(
        compared.map((p) => p.player_id),
        comp,
      ),
      names: compared.map((p) => shortName(p)),
    });
  }
  if (hasStudy) stops.push({ id: 'case', href: CASE_STUDY_PATH, names: [] });
  return stops.length >= 2 ? stops : [];
}
