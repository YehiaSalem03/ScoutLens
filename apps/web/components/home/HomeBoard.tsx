import { CHAT_PERSONA_STARTERS } from '@scoutlens/shared';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { MagnetDrop } from '@/components/motion/MagnetDrop';
import { Stagger } from '@/components/motion/Stagger';
import { buttonClass } from '@/components/ui/Button';
import { displayName } from '@/lib/format';
import { strings } from '@/lib/strings';
import { teamHref } from '@/lib/team-params';
import type { LeagueStory } from '@/components/team/league-story';
import type { ClassicMatch } from './classic-match';
import { HomeAsk } from './HomeAsk';
import { HeroPitch } from './hero/HeroPitch';
import { HeroPitchStatic } from './hero/HeroPitchStatic';
import { HeroTicker } from './hero/HeroTicker';
import type { HeroData } from './hero/hero-data';
import { Spotlight } from './Spotlight';
import type { SpotlightPlayer } from './spotlight-picks';
import { StoryBars } from './StoryBars';

export interface HomeCounts {
  players: number | null;
  teams: number | null;
  matches: number | null;
}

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
  const H = strings.home;
  const team = story?.over.row;
  const compareIds = spotlight.map((p) => p.row.player_id);
  const compareNames = spotlight.map((p) => displayName(p.row));
  const compareHref = `/compare?ids=${compareIds.join(',')}${comp ? `&comp=${encodeURIComponent(comp)}` : ''}`;
  const question = team ? H.entries.ask.question(team.name) : CHAT_PERSONA_STARTERS.scouting[0];
  const hasStats = counts.players !== null || counts.teams !== null || counts.matches !== null;
  const top = spotlight[0];
  // The path a first visit takes, and the script of the demo: team story, a player, a replay, a question.
  const steps: { id: string; title: string; body: ReactNode }[] = [];
  if (team) {
    steps.push({
      id: 'team',
      title: H.entries.team.title,
      body: (
        <>
          <p className="text-base text-chalk-2">{H.entries.team.body(team.name)}</p>
          <Link
            href={teamHref(team.team_id, comp ? { comp } : {})}
            className={buttonClass('secondary', 'md')}
          >
            {H.entries.team.cta}
          </Link>
        </>
      ),
    });
  }
  if (top) {
    steps.push({
      id: 'player',
      title: H.entries.player.title,
      body: (
        <>
          <p className="text-base text-chalk-2">{H.entries.player.body(displayName(top.row))}</p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Link
              href={`/players/${top.row.player_id}?comp=${encodeURIComponent(top.row.comp_season)}`}
              className={buttonClass('secondary', 'md')}
            >
              {H.entries.player.cta}
            </Link>
            {spotlight.length >= 2 && (
              <Link
                href={compareHref}
                className="text-base underline"
                title={compareNames.join(', ')}
              >
                {H.entries.compare.cta}
              </Link>
            )}
          </div>
        </>
      ),
    });
  }
  if (match) {
    steps.push({
      id: 'match',
      title: H.entries.match.title,
      body: (
        <>
          <p className="text-base text-chalk-2">
            {H.entries.match.body(match.home, match.away, match.score)}
          </p>
          <Link href={`/matches/${match.id}/replay`} className={buttonClass('secondary', 'md')}>
            {H.entries.match.cta}
          </Link>
        </>
      ),
    });
  }
  steps.push({
    id: 'ask',
    title: H.entries.ask.title,
    body: <HomeAsk question={question} persona={team ? 'season' : 'scouting'} />,
  });
  const heroName = top ? displayName(top.row) : '';
  const hasStrip = hasStats || compName !== null;
  return (
    <>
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
              aria-label={
                story && team ? H.story.headline(team.name, story.over.points) : undefined
              }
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
                {counts.players !== null && (
                  <Count label={H.stats.players} value={counts.players} />
                )}
                {counts.teams !== null && <Count label={H.stats.teams} value={counts.teams} />}
                {counts.matches !== null && (
                  <Count label={H.stats.matches} value={counts.matches} />
                )}
              </dl>
            )}
            <p className="text-sm text-chalk-2 md:ml-auto">{H.hero.source(compName)}</p>
          </div>
        )}
      </section>

      <div className="mx-auto max-w-7xl">
        {caseStudy}
        {spotlight.length > 0 && (
          <div className="py-8">
            <Spotlight players={spotlight} comp={comp} />
          </div>
        )}

        <section aria-labelledby="home-start" className="mt-8">
          <div className="mb-3 flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <h2 id="home-start" className="text-2xl">
              {H.entries.label}
            </h2>
            <p className="text-base text-chalk-2">{H.entries.intro}</p>
          </div>
          <Stagger
            as="ol"
            className="grid gap-4 md:auto-cols-fr md:grid-flow-col"
            itemClassName="min-w-0"
          >
            {steps.map((step, i) => (
              <div
                key={step.id}
                className="h-full space-y-3 rounded-board border-2 border-line bg-slate p-5 transition-[transform,box-shadow] duration-(--dur-1) hover:-translate-y-1 hover:shadow-(--glow-handle)"
              >
                <h3 className="flex items-center gap-3 text-lg">
                  <MagnetDrop delay={i * 0.12}>
                    <span
                      aria-hidden="true"
                      className={`num grid size-8 shrink-0 place-items-center rounded-full text-base font-semibold ${STEP_TONES[i % STEP_TONES.length]}`}
                    >
                      {i + 1}
                    </span>
                  </MagnetDrop>
                  {step.title}
                </h3>
                {step.body}
              </div>
            ))}
          </Stagger>
        </section>
      </div>
    </>
  );
}

const STEP_TONES = [
  'bg-magnet-red text-magnet-ink',
  'bg-magnet-blue text-magnet-ink',
  'bg-magnet-yellow text-magnet-yellow-ink',
  'bg-magnet-neutral text-magnet-ink',
];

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
