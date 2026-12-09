import { notFound } from 'next/navigation';
import { ErrorState } from '@/components/ui/ErrorState';
import { HighlightCards } from '@/components/profile/HighlightCards';
import { PlayerHeader } from '@/components/profile/PlayerHeader';
import { ProfileCards } from '@/components/profile/ProfileCards';
import { resolveCard } from '@/hooks/resolveCard';
import {
  fetchMeta,
  fetchPlayerDashboard,
  fetchPlayerHeader,
  type PlayerHeader as Header,
} from '@/lib/api';
import { strings } from '@/lib/strings';

/**
 * Player profile (server shell). The server renders the header and the deterministic highlight
 * cards; the cards that need interaction (radar, form trend, pitch tabs) are client components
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
      <ErrorState title={strings.profile.headerErrorTitle} className="mx-auto max-w-3xl">
        {strings.profile.headerErrorBody}
      </ErrorState>
    );
  }
  if (!header) notFound();

  const [dashboard, meta] = await Promise.all([
    fetchPlayerDashboard(playerId, header.comp_season).catch(() => null),
    fetchMeta().catch(() => null),
  ]);
  const highlights = dashboard ? resolveCard(dashboard, 'highlights') : null;
  const keyMetrics = dashboard ? resolveCard(dashboard, 'key_metrics_table') : null;
  const highlightsCard = highlights?.state === 'ready' ? highlights.card : null;

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <PlayerHeader
        header={header}
        takeaway={highlightsCard?.has_data ? highlightsCard.insight : null}
        keyMetrics={keyMetrics?.state === 'ready' ? keyMetrics.card : null}
      />
      <ProfileCards
        playerId={playerId}
        comp={header.comp_season}
        dataVersion={meta?.data_version ?? 'unknown'}
        initialDashboard={dashboard}
        highlights={<HighlightCards card={highlightsCard} failed={highlights?.state !== 'ready'} />}
      />
    </div>
  );
}
