import type { ReactNode } from 'react';
import type { LeagueStory } from '@/components/team/league-story';
import { displayName } from '@/lib/format';
import type { ClassicMatch } from './classic-match';
import type { HeroData } from './hero/hero-data';
import { HomeHero, type HomeCounts } from './HomeHero';
import { HomeStart } from './HomeStart';
import { Spotlight } from './Spotlight';
import type { SpotlightPlayer } from './spotlight-picks';

/**
 * Home's board: the one league story from the table, the three players with the most non-penalty
 * goals, and three ways in (compare a trio, relive a match, ask a question). It states what
 * ScoutLens finds before the search below asks for any input. Every part drops out on its own
 * when its data is missing, so an API outage leaves a calm page, not a broken one.
 */
export function HomeBoard({
  compName,
  comp,
  story,
  spotlight,
  match,
  counts,
  hero = null,
  caseStudy = null,
  tour = null,
}: {
  compName: string | null;
  comp?: string | undefined;
  story: LeagueStory | null;
  spotlight: readonly SpotlightPlayer[];
  match: ClassicMatch | null;
  counts: HomeCounts;
  /** The live pitch's data; the hero reads it, null when the shot or pass cards are missing. */
  hero?: HeroData | null;
  /** The case study band, drawn by the server; null when there are no results to show. */
  caseStudy?: ReactNode;
  /** The button that opens the tour, beside the story's link. */
  tour?: ReactNode;
}) {
  const top = spotlight[0];
  return (
    <>
      <HomeHero
        compName={compName}
        comp={comp}
        story={story}
        counts={counts}
        hero={hero}
        heroName={top ? displayName(top.row) : ''}
        tour={tour}
      />

      <div className="mx-auto max-w-7xl">
        {caseStudy}
        {spotlight.length > 0 && (
          <div className="py-8">
            <Spotlight players={spotlight} comp={comp} />
          </div>
        )}

        <HomeStart comp={comp} story={story} spotlight={spotlight} match={match} />
      </div>
    </>
  );
}
