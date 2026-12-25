import type { Metadata } from 'next';
import { Breadcrumbs } from '@/components/layout/Breadcrumbs';
import { notFound } from 'next/navigation';
import { EmptyState } from '@/components/ui/EmptyState';
import { ShareButton } from '@/components/ui/ShareButton';
import { FullTimeStats } from '@/components/matches/FullTimeStats';
import { KeyMoments } from '@/components/moments/KeyMoments';
import { FinalScore, LineupBoards } from '@/components/replay/LineupBoard';
import { ReplayView } from '@/components/replay/ReplayView';
import { parseReplaySpeed } from '@/components/replay/replay-speed';
import { fetchMatch, fetchMatchMoments, fetchMatchStats } from '@/lib/api';
import { previewMetadata } from '@/lib/og/metadata';
import { loadMatchPreview } from '@/lib/og/preview-data';
import { strings } from '@/lib/strings';

/** The title and description of a shared link: the fixture, its date and the expected goals. */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const preview = await loadMatchPreview(Number((await params).id));
  return preview ? previewMetadata(preview) : {};
}

/** Replay screen (server shell): loads the match once, then the client view owns the stream. */
export default async function ReplayPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const speed = parseReplaySpeed(query['speed']);
  const fromRaw = Number(Array.isArray(query['from']) ? query['from'][0] : query['from']);
  const from = Number.isInteger(fromRaw) && fromRaw > 0 ? fromRaw : 0;
  const matchId = Number(id);
  if (!Number.isInteger(matchId) || matchId <= 0) notFound();
  const found = fetchMatch(matchId);
  const [match, moments, stats] = await Promise.all([
    found,
    // With the replay off the API has no moments to give, so it is not asked. A failed load is
    // said in the section itself and leaves the rest of the page working.
    found.then((m) => (m?.replay_enabled ? fetchMatchMoments(matchId).catch(() => null) : null)),
    // The panel says the stats are unavailable; a failed load must not take the whole page down.
    fetchMatchStats(matchId).catch(() => null),
  ]);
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
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl">{strings.replay.title(match.home.name, match.away.name)}</h1>
          <ShareButton />
        </div>
        <p className="text-base text-chalk-2">
          {strings.replay.subtitle(match.match_date, match.stage, match.match_week)}
        </p>
      </header>
      {match.replay_enabled ? (
        <ReplayView
          match={match}
          initialSpeed={speed}
          initialFrom={from}
          score={<FinalScore match={match} />}
          moments={
            <KeyMoments
              data={moments}
              teamNames={{ home: match.home.name, away: match.away.name }}
              comp={match.comp_season}
            />
          }
          fullTime={
            <FullTimeStats
              stats={stats}
              home={match.home.name}
              away={match.away.name}
              matchId={matchId}
            />
          }
          stats={stats}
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
