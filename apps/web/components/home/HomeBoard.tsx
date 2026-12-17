import Link from 'next/link';
import type { ReactNode } from 'react';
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
              className="text-3xl font-extrabold leading-none tracking-tight md:text-5xl"
            >
              {story && team ? H.story.headline(team.name, story.over.points) : H.fallbackTitle}
            </h1>
            {story && team ? (
              <>
                <p className="max-w-prose text-lg leading-snug text-chalk">
                  {H.story.detail(team.pts, team.xpts)}
                </p>
                <StoryBars team={team.name} pts={team.pts} xpts={team.xpts} />
                <Link
                  href={teamHref(team.team_id, comp ? { comp } : {})}
                  className={buttonClass('secondary', 'md')}
                >
                  {H.story.open(team.name)}
                </Link>
              </>
            ) : (
              <p className="max-w-prose text-lg leading-snug text-chalk">{H.fallbackBody}</p>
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
        <div className="mb-3 flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <h2 id="home-start" className="text-2xl">
            {H.entries.label}
          </h2>
          <p className="text-base text-chalk-2">{H.entries.intro}</p>
        </div>
        <ol className="grid divide-y-2 divide-line border-y-2 border-line md:auto-cols-fr md:grid-flow-col md:divide-x-2 md:divide-y-0">
          {steps.map((step, i) => (
            <li key={step.id} className="space-y-3 py-5 md:px-6 md:first:pl-0 md:last:pr-0">
              <h3 className="flex items-center gap-2 text-lg">
                <span
                  aria-hidden="true"
                  className="num grid size-7 shrink-0 place-items-center rounded-full border-2 border-line-strong text-base"
                >
                  {i + 1}
                </span>
                {step.title}
              </h3>
              {step.body}
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}

function Count({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline gap-2">
      <dt className="text-base text-chalk-2">{label}</dt>
      <dd className="num text-lg font-semibold">{value}</dd>
    </div>
  );
}
