'use client';

import type { Dashboard } from '@scoutlens/shared';
import { NarrationScopeProvider } from '@/components/ai/narration-scope';
import { resolveCard, type CardState } from '@/hooks/resolveCard';
import { useDashboard } from '@/hooks/useCard';
import { strings } from '@/lib/strings';
import { CardSlot } from '@/components/cards/CardSlot';
import { PitchTabs } from './PitchTabs';
import { profileSlotCopy, profileVisual } from './profile-slot';

/** The dashboard cards this screen shows (highlights are rendered by the server shell). */
export const PROFILE_CARD_IDS = [
  'radar',
  'form_trend',
  'key_metrics_table',
  'similar_preview',
] as const;

/**
 * Client cards of the profile. The server passes the dashboard it already fetched so first paint
 * has the cards; if that fetch failed it passes null and the cards fetch it themselves, with
 * their own loading and error states. `retry` refetches the one dashboard request every card
 * shares, so a failed card never needs a page reload.
 */
export function ProfileCards({
  playerId,
  comp,
  dataVersion,
  initialDashboard,
}: {
  playerId: number;
  comp: string;
  dataVersion: string;
  initialDashboard: Dashboard | null;
}) {
  const query = useDashboard({ playerId, comp, dataVersion, initial: initialDashboard });
  const stateOf = (id: string): CardState =>
    query.data
      ? resolveCard(query.data, id)
      : query.isError
        ? { state: 'failed' }
        : { state: 'loading' };
  return (
    <NarrationScopeProvider scope={{ view: 'player', id: playerId, comp, dataVersion }}>
      <div className="space-y-4">
        <div className="grid gap-4 lg:grid-cols-2">
          {PROFILE_CARD_IDS.map((id) => (
            <CardSlot
              key={id}
              id={id}
              title={strings.profile.cardTitles[id] ?? id}
              state={stateOf(id)}
              onRetry={() => void query.refetch()}
              visual={profileVisual}
              copy={profileSlotCopy}
            />
          ))}
        </div>
        <PitchTabs playerId={playerId} comp={comp} dataVersion={dataVersion} />
      </div>
    </NarrationScopeProvider>
  );
}
