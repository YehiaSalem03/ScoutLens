import { Breadcrumbs } from '@/components/layout/Breadcrumbs';
import { notFound } from 'next/navigation';
import { EmptyState } from '@/components/ui/EmptyState';
import { FinalScore, LineupBoards } from '@/components/replay/LineupBoard';
import { ReplayView } from '@/components/replay/ReplayView';
import { parseReplaySpeed } from '@/components/replay/replay-speed';
import { fetchMatch } from '@/lib/api';
import { strings } from '@/lib/strings';

/** Replay screen (server shell): loads the match once, then the client view owns the stream. */
export default async function ReplayPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const speed = parseReplaySpeed((await searchParams)['speed']);
  const matchId = Number(id);
  if (!Number.isInteger(matchId) || matchId <= 0) notFound();
  const match = await fetchMatch(matchId);
  if (!match) notFound();
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="space-y-2 border-b-2 border-line pb-5">
        <Breadcrumbs
          items={[
            {
              label: strings.nav.matches,
              href: `/matches?comp=${encodeURIComponent(match.comp_season)}`,
            },
            { label: strings.replay.title(match.home.name, match.away.name) },
          ]}
        />
        <h1 className="text-3xl">{strings.replay.title(match.home.name, match.away.name)}</h1>
        <p className="text-base text-chalk-2">
          {strings.replay.subtitle(match.match_date, match.stage)}
        </p>
      </header>
      {match.replay_enabled ? (
        <ReplayView
          match={match}
          initialSpeed={speed}
          score={<FinalScore match={match} />}
          boards={<LineupBoards match={match} />}
        />
      ) : (
        <EmptyState title={strings.matches.disabledTitle}>
          {strings.matches.disabledBody}
        </EmptyState>
      )}
    </div>
  );
}
