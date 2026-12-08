'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useQueryStates } from 'nuqs';
import { useState } from 'react';
import type { Dashboard } from '@scoutlens/shared';
import { EmptyState } from '@/components/ui/EmptyState';
import { resolveCard, type CardState } from '@/hooks/resolveCard';
import { fetchCompare } from '@/lib/api';
import { cleanIds, compareKey, compareParsers, MAX_COMPARE, MIN_COMPARE } from '@/lib/compare-params';
import { strings } from '@/lib/strings';
import { CompareCard } from './CompareCard';
import { readComparedPlayers } from './MetricTable';
import { PlayerPicker, type PickedPlayer } from './PlayerPicker';

const CARD_IDS = ['radar_overlay', 'metric_table', 'shot_maps'] as const;

/**
 * The compare screen body. The ids live in the URL (`?ids=1,2,3`), so a comparison is a link;
 * the picker only edits that URL. Names for chips come from three places in order: the server's
 * lookup, players picked in this session, and the compare dashboard itself (so back-button
 * navigation, which loses the session map, still shows names once the dashboard is loaded).
 */
export function CompareView({
  dataVersion,
  initialNames,
  initialDashboard,
}: {
  dataVersion: string;
  initialNames: Record<number, string>;
  initialDashboard: Dashboard | null;
}) {
  const [params, setParams] = useQueryStates(compareParsers, { history: 'push' });
  const ids = cleanIds(params.ids);
  const comp = params.comp ?? undefined;
  const key = compareKey(ids, comp);
  // The server rendered the URL we hydrated with: its dashboard belongs to that key only.
  const [initialKey] = useState(key);
  const [picked, setPicked] = useState<Record<number, string>>(initialNames);

  const enough = ids.length >= MIN_COMPARE;
  const query = useQuery({
    queryKey: ['compare', dataVersion, key],
    queryFn: () => fetchCompare(ids, comp),
    enabled: enough,
    initialData: key === initialKey ? (initialDashboard ?? undefined) : undefined,
    staleTime: Infinity,
    retry: false,
  });

  const fromDashboard = new Map<number, string>();
  for (const card of query.data?.charts ?? []) {
    for (const p of readComparedPlayers(card)) fromDashboard.set(p.playerId, p.name);
  }
  const nameOf = (id: number) => picked[id] ?? fromDashboard.get(id) ?? strings.compare.unknownPlayer(id);

  function add(player: PickedPlayer) {
    setPicked((prev) => ({ ...prev, [player.playerId]: player.name }));
    // Updater form: two quick picks must build on each other, not on a stale render's ids.
    void setParams((old) => ({ ids: cleanIds([...old.ids, player.playerId]) }));
  }
  function remove(id: number) {
    void setParams((old) => {
      const next = old.ids.filter((x) => x !== id);
      return { ids: next.length ? next : null };
    });
  }

  const stateOf = (cardId: string): CardState =>
    query.data ? resolveCard(query.data, cardId) : query.isError ? { state: 'failed' } : { state: 'loading' };

  return (
    <div className="space-y-4">
      <PlayerPicker comp={comp} excludeIds={ids} max={MAX_COMPARE} dataVersion={dataVersion} onPick={add} />

      {ids.length > 0 && (
        <ul aria-label={strings.compare.selectedLabel} className="flex flex-wrap gap-2">
          {ids.map((id) => (
            <li key={id} data-testid="compare-chip" className="flex items-center gap-1 rounded-full border border-line bg-surface py-1 pl-3 pr-1 text-sm">
              <Link href={`/players/${id}${comp ? `?comp=${encodeURIComponent(comp)}` : ''}`} className="hover:underline" aria-label={strings.compare.viewProfile(nameOf(id))}>
                {nameOf(id)}
              </Link>
              <button
                type="button"
                onClick={() => remove(id)}
                aria-label={strings.compare.remove(nameOf(id))}
                className="rounded-full px-2 text-ink-muted hover:bg-surface-raised hover:text-ink"
              >
                <span aria-hidden="true">×</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {!enough ? (
        <EmptyState>{ids.length === 0 ? strings.compare.prompt : `${strings.compare.needMore(ids.length)} ${strings.compare.prompt}`}</EmptyState>
      ) : query.isError && !query.data ? (
        <div role="alert" className="rounded-lg border border-negative/50 p-4">
          <p className="font-medium text-negative">{strings.compare.errorTitle}</p>
          <p className="mt-1 text-sm text-ink-muted">{strings.compare.errorBody}</p>
          <button type="button" onClick={() => void query.refetch()} className="mt-3 rounded-md border border-line px-3 py-1 text-sm hover:bg-surface-raised">
            {strings.compare.retry}
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {CARD_IDS.map((id) => (
            <CompareCard key={id} id={id} state={stateOf(id)} onRetry={() => void query.refetch()} />
          ))}
        </div>
      )}
    </div>
  );
}
