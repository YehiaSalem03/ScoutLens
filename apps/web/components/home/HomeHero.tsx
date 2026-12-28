/**
 * The top of Home: the one league story from the table beside the live pitch, and the counts of
 * what the data holds.
 */
import Link from 'next/link';
import type { ReactNode } from 'react';
import { buttonClass } from '@/components/ui/Button';
import type { LeagueStory } from '@/components/team/league-story';
import { strings } from '@/lib/strings';
import { teamHref } from '@/lib/team-params';
import { HeroPitch } from './hero/HeroPitch';
import { HeroPitchStatic } from './hero/HeroPitchStatic';
import { HeroTicker } from './hero/HeroTicker';
import type { HeroData } from './hero/hero-data';
import { StoryBars } from './StoryBars';

export interface HomeCounts {
  players: number | null;
  teams: number | null;
  matches: number | null;
}

export function HomeHero({
  compName,
  comp,
  story,
  counts,
  hero,
  heroName,
  tour,
}: {
  compName: string | null;
  comp: string | undefined;
  story: LeagueStory | null;
  counts: HomeCounts;
  hero: HeroData | null;
  /** The player whose season the live pitch draws. */
  heroName: string;
  tour: ReactNode;
}) {
  const H = strings.home;
  const team = story?.over.row;
  const hasStats = counts.players !== null || counts.teams !== null || counts.matches !== null;
  const hasStrip = hasStats || compName !== null;
  return (
    <section
      aria-labelledby="home-finding"
      className="hero-night relative -mx-4 -mt-6 flex flex-col overflow-hidden md:-mx-6 lg:min-h-[80vh]"
    >
      <div
        aria-hidden="true"
        className="hero-scrim pointer-events-none absolute inset-0 z-[1] hidden lg:block"
      />
      <div className="pointer-events-none relative z-10 px-4 pt-8 lg:flex-1 md:px-12 md:pt-16">
        <div data-tour="headline" className="min-w-0 max-w-xl space-y-5">
          <h1
            id="home-finding"
            // The rolling digits read one character at a time; the label gives the sentence whole.
            aria-label={story && team ? H.story.headline(team.name, story.over.points) : undefined}
            className="text-3xl font-extrabold leading-none tracking-tight md:text-5xl"
          >
            {story && team ? (
              <Headline team={team.name} points={story.over.points} />
            ) : (
              H.fallbackTitle
            )}
          </h1>
          {story && team ? (
            <>
              <p className="max-w-prose text-lg leading-snug text-chalk">
                {H.story.detail(team.pts, team.xpts)}
              </p>
              <div className="pointer-events-auto space-y-5">
                <StoryBars team={team.name} pts={team.pts} xpts={team.xpts} />
                <div className="flex flex-wrap items-center gap-3">
                  <Link
                    href={teamHref(team.team_id, comp ? { comp } : {})}
                    className={buttonClass('primary', 'md')}
                  >
                    {H.story.open(team.name)}
                  </Link>
                  {tour}
                </div>
              </div>
            </>
          ) : (
            <>
              <p className="max-w-prose text-lg leading-snug text-chalk">{H.fallbackBody}</p>
              <div className="pointer-events-auto empty:hidden">{tour}</div>
            </>
          )}
        </div>
      </div>
      <div
        data-testid="hero-pitch"
        data-tour="pitch"
        data-hero={hero ? 'live' : 'empty'}
        className={`relative mt-6 h-[55svh] lg:absolute lg:left-[max(42%,40rem)] lg:right-0 lg:top-0 lg:mt-0 lg:h-auto ${hasStrip ? 'lg:bottom-24' : 'lg:bottom-0'}`}
      >
        {hero ? <HeroPitch hero={hero} playerName={heroName} /> : <HeroPitchStatic />}
      </div>
      {hasStrip && (
        <div className="relative z-10 flex flex-col gap-3 border-t-2 border-line px-4 py-4 md:flex-row md:items-baseline md:gap-x-10 md:px-12 md:py-5">
          {hasStats && (
            <dl data-testid="home-stats" className="grid grid-cols-3 gap-4 md:flex md:gap-x-10">
              {counts.players !== null && <Count label={H.stats.players} value={counts.players} />}
              {counts.teams !== null && <Count label={H.stats.teams} value={counts.teams} />}
              {counts.matches !== null && <Count label={H.stats.matches} value={counts.matches} />}
            </dl>
          )}
          <p className="text-sm text-chalk-2 md:ml-auto">{H.hero.source(compName)}</p>
        </div>
      )}
    </section>
  );
}

/** The headline, with only its number rolling up from zero: the sentence around it is static text. */
function Headline({ team, points }: { team: string; points: number }) {
  const full = strings.home.story.headline(team, points);
  const figure = points.toFixed(1);
  const at = full.lastIndexOf(figure);
  if (at < 0) return <>{full}</>;
  return (
    <>
      {full.slice(0, at)}
      <HeroTicker value={points} kind="points" />
      {full.slice(at + figure.length)}
    </>
  );
}

function Count({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex flex-col gap-0.5 md:flex-row md:items-baseline md:gap-2">
      <dt className="text-base text-chalk-2">{label}</dt>
      <dd className="num text-lg font-semibold">
        <HeroTicker value={value} kind="count" />
      </dd>
    </div>
  );
}
