import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ErrorState } from '@/components/ui/ErrorState';
import { HighlightCards } from '@/components/profile/HighlightCards';
import { PlayerHeader } from '@/components/profile/PlayerHeader';
import { ProfileCards } from '@/components/profile/ProfileCards';
import { boardTally } from '@/components/profile/board-hero';
import { resolveCard } from '@/hooks/resolveCard';
import {
  fetchMeta,
  fetchPitchCard,
  fetchPlayerDashboard,
  fetchPlayerHeader,
  type PlayerHeader as Header,
} from '@/lib/api';
import { displayName } from '@/lib/format';
import { previewMetadata } from '@/lib/og/metadata';
import { loadPlayerPreview } from '@/lib/og/preview-data';
import { strings } from '@/lib/strings';

/** The title and description of a shared link: the player's name and the page's own finding. */
export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<Metadata> {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const comp = typeof query.comp === 'string' && query.comp ? query.comp : undefined;
  const preview = await loadPlayerPreview(Number(id), comp);
  return preview ? previewMetadata(preview) : {};
}

/**
 * Player profile (server shell). The server renders the board hero (header plus the shot map
 * fetched here) and the deterministic highlight cards; the cards that need interaction (radar, form trend, pitch tabs) are client components
 * seeded with the dashboard fetched here. If the API is down the page says so in an alert instead
 * of throwing, and an unknown id is a real 404.
 */
export default async function PlayerPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const playerId = Number(id);
  if (!Number.isInteger(playerId) || playerId <= 0) notFound();
  const comp = typeof query.comp === 'string' && query.comp ? query.comp : undefined;

  let header: Header | null;
  try {
    header = await fetchPlayerHeader(playerId, comp);
  } catch {
    return (
      <ErrorState refresh title={strings.profile.headerErrorTitle} className="mx-auto max-w-3xl">
        {strings.profile.headerErrorBody}
      </ErrorState>
    );
  }
  if (!header) notFound();

  const [dashboard, meta, shots] = await Promise.all([
    fetchPlayerDashboard(playerId, header.comp_season).catch(() => null),
    fetchMeta().catch(() => null),
    fetchPitchCard(playerId, 'shots', header.comp_season).catch(() => null),
  ]);
  const highlights = dashboard ? resolveCard(dashboard, 'highlights') : null;
  const highlightsCard = highlights?.state === 'ready' ? highlights.card : null;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PlayerHeader
        header={header}
        tally={boardTally(shots)}
        takeaway={highlightsCard?.has_data ? highlightsCard.insight : null}
      />
      <ProfileCards
        playerId={playerId}
        playerName={displayName(header)}
        comp={header.comp_season}
        dataVersion={meta?.data_version ?? 'unknown'}
        initialDashboard={dashboard}
        highlights={<HighlightCards card={highlightsCard} failed={highlights?.state !== 'ready'} />}
      />
    </div>
  );
}
