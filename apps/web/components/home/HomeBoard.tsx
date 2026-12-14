import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { buttonClass } from '@/components/ui/Button';
import { displayName } from '@/lib/format';
import { strings } from '@/lib/strings';
import { teamHref } from '@/lib/team-params';
import type { LeagueStory } from '@/components/team/league-story';
import type { ClassicMatch } from './classic-match';
import { HomeAsk } from './HomeAsk';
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
}: {
  compName: string | null;
  comp?: string | undefined;
  story: LeagueStory | null;
  spotlight: readonly SpotlightPlayer[];
  match: ClassicMatch | null;
  counts: HomeCounts;
}) {
  const H = strings.home;
  const team = story?.over.row;
  const compareIds = spotlight.map((p) => p.row.player_id);
  const compareNames = spotlight.map((p) => displayName(p.row));
  const compareHref = `/compare?ids=${compareIds.join(',')}${comp ? `&comp=${encodeURIComponent(comp)}` : ''}`;
  const question = team ? H.entries.ask.question(team.name) : strings.chat.starters.scouting[0];
  const hasStats = counts.players !== null || counts.teams !== null || counts.matches !== null;
  return (
    <>
      <section
        aria-labelledby="home-finding"
        className="-mx-4 bg-slate px-4 py-8 md:mx-0 md:rounded-board md:p-10"
      >
        <div
          className={`grid gap-10 ${spotlight.length > 0 ? 'lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]' : ''}`}
        >
          <div className="min-w-0 space-y-5">
            {compName && <p className="text-base text-chalk-2">{compName}</p>}
            <h1
              id="home-finding"
              className="text-4xl font-extrabold leading-none tracking-tight md:text-5xl"
            >
              {story && team ? H.story.headline(team.name, story.over.points) : H.fallbackTitle}
            </h1>
            {story && team ? (
              <>
                <p className="max-w-prose text-xl leading-snug text-chalk">
                  {H.story.detail(team.pts, team.xpts)}
                </p>
                <StoryBars team={team.name} pts={team.pts} xpts={team.xpts} />
                <Link
                  href={teamHref(team.team_id, comp ? { comp } : {})}
                  className={buttonClass('secondary', 'md')}
                >
                  {H.story.open(team.name)}
                  <ArrowRight aria-hidden="true" className="size-4" />
                </Link>
              </>
            ) : (
              <p className="max-w-prose text-xl leading-snug text-chalk">{H.fallbackBody}</p>
            )}
          </div>
          <Spotlight players={spotlight} comp={comp} />
        </div>
        {hasStats && (
          <dl
            data-testid="home-stats"
            className="mt-8 flex flex-wrap gap-x-10 gap-y-2 border-t-2 border-line pt-5"
          >
            {counts.players !== null && (
              <Count label={H.stats.players} value={counts.players.toLocaleString('en-GB')} />
            )}
            {counts.teams !== null && <Count label={H.stats.teams} value={String(counts.teams)} />}
            {counts.matches !== null && (
              <Count label={H.stats.matches} value={counts.matches.toLocaleString('en-GB')} />
            )}
          </dl>
        )}
      </section>

      <section aria-labelledby="home-start" className="mt-8">
        <h2 id="home-start" className="sr-only">
          {H.entries.label}
        </h2>
        <ul className="grid divide-y-2 divide-line border-y-2 border-line md:auto-cols-fr md:grid-flow-col md:divide-x-2 md:divide-y-0">
          {spotlight.length >= 2 && (
            <li className="space-y-3 py-5 md:px-6 md:first:pl-0">
              <h3 className="text-xl">{H.entries.compare.title}</h3>
              <p className="text-base text-chalk-2">
                {H.entries.compare.body(compareNames.join(', '))}
              </p>
              <Link href={compareHref} className={buttonClass('secondary', 'md')}>
                {H.entries.compare.cta}
              </Link>
            </li>
          )}
          {match && (
            <li className="space-y-3 py-5 md:px-6">
              <h3 className="text-xl">{H.entries.match.title}</h3>
              <p className="text-base text-chalk-2">
                {H.entries.match.body(match.home, match.away, match.score)}
              </p>
              <Link href={`/matches/${match.id}/replay`} className={buttonClass('secondary', 'md')}>
                {H.entries.match.cta}
              </Link>
            </li>
          )}
          <li className="space-y-3 py-5 md:px-6 md:last:pr-0">
            <h3 className="text-xl">{H.entries.ask.title}</h3>
            <HomeAsk question={question} persona={team ? 'season' : 'scouting'} />
          </li>
        </ul>
      </section>
    </>
  );
}

function Count({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline gap-2">
      <dt className="text-base text-chalk-2">{label}</dt>
      <dd className="num text-xl font-semibold">{value}</dd>
    </div>
  );
}
