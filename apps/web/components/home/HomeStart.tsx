/** Three ways in, in the order a first visit takes them: a team, a player, a replay, a question. */
import { CHAT_PERSONA_STARTERS } from '@scoutlens/shared';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { MagnetDrop } from '@/components/motion/MagnetDrop';
import { Stagger } from '@/components/motion/Stagger';
import { buttonClass } from '@/components/ui/Button';
import type { LeagueStory } from '@/components/team/league-story';
import { displayName } from '@/lib/format';
import { strings } from '@/lib/strings';
import { teamHref } from '@/lib/team-params';
import type { ClassicMatch } from './classic-match';
import { HomeAsk } from './HomeAsk';
import type { SpotlightPlayer } from './spotlight-picks';

const STEP_TONES = [
  'bg-magnet-red text-magnet-ink',
  'bg-magnet-blue text-magnet-ink',
  'bg-magnet-yellow text-magnet-yellow-ink',
  'bg-magnet-neutral text-magnet-ink',
];

export function HomeStart({
  comp,
  story,
  spotlight,
  match,
}: {
  comp: string | undefined;
  story: LeagueStory | null;
  spotlight: readonly SpotlightPlayer[];
  match: ClassicMatch | null;
}) {
  const H = strings.home;
  const team = story?.over.row;
  const compareIds = spotlight.map((p) => p.row.player_id);
  const compareNames = spotlight.map((p) => displayName(p.row));
  const compareHref = `/compare?ids=${compareIds.join(',')}${comp ? `&comp=${encodeURIComponent(comp)}` : ''}`;
  const question = team ? H.entries.ask.question(team.name) : CHAT_PERSONA_STARTERS.scouting[0];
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
  );
}
