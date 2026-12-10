import { Breadcrumbs } from '@/components/layout/Breadcrumbs';
import { notFound } from 'next/navigation';
import { EmptyState } from '@/components/ui/EmptyState';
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
    <div className="mx-auto max-w-6xl space-y-4">
      <div>
        <Breadcrumbs
          items={[
            {
              label: strings.nav.matches,
              href: `/matches?comp=${encodeURIComponent(match.comp_season)}`,
            },
            { label: strings.replay.title(match.home.name, match.away.name) },
          ]}
        />
        <h1 className="text-2xl font-semibold">
          {strings.replay.title(match.home.name, match.away.name)}
        </h1>
        <p className="text-sm text-ink-muted">
          {strings.replay.subtitle(match.match_date, match.stage)}
        </p>
      </div>
      {match.replay_enabled ? (
        <ReplayView match={match} initialSpeed={speed} />
      ) : (
        <EmptyState title={strings.matches.disabledTitle}>
          {strings.matches.disabledBody}
        </EmptyState>
      )}
    </div>
  );
}
