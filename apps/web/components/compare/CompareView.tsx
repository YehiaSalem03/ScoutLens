'use client';

import { useQuery } from '@tanstack/react-query';
import { useQueryStates } from 'nuqs';
import { useState, type ReactNode } from 'react';
import type { Dashboard } from '@scoutlens/shared';
import { NarrationScopeProvider } from '@/components/ai/narration-scope';
import { RadarFocusProvider } from '@/components/pitch/radar-focus';
import { EmptyState } from '@/components/ui/EmptyState';
import { ShareButton } from '@/components/ui/ShareButton';
import { resolveCard, type CardState } from '@/hooks/resolveCard';
import { fetchCompare } from '@/lib/api';
import {
  cleanIds,
  compareKey,
  compareParsers,
  MAX_COMPARE,
  MIN_COMPARE,
} from '@/lib/compare-params';
import { strings } from '@/lib/strings';
import { CompareCard } from './CompareCard';
import { countLeads, readComparedPlayers, readMetricTable } from './MetricTable';
import { PlayerCards } from './PlayerCards';
import { PlayerPicker, type PickedPlayer } from './PlayerPicker';
import { readVerdictLines, VerdictBlock } from './VerdictBlock';
import { ErrorState } from '@/components/ui/ErrorState';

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
  suggestions = null,
}: {
  dataVersion: string;
  initialNames: Record<number, string>;
  initialDashboard: Dashboard | null;
  /** Ready-made comparisons for the empty screen, rendered on the server so they stay out of the client bundle. */
  suggestions?: ReactNode;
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
  const nameOf = (id: number) =>
    picked[id] ?? fromDashboard.get(id) ?? strings.compare.unknownPlayer(id);

  // Who leads how many rows: from the metric table the API already decided (never recomputed here).
  const metricCard = query.data?.charts.find((c) => c.id === 'metric_table');
  const comparedInfo = metricCard ? readComparedPlayers(metricCard) : [];
  const metricRows = metricCard?.has_data ? readMetricTable(metricCard, comparedInfo) : [];
  const leads = countLeads(metricRows, comparedInfo);
  const leadsOf = (id: number) =>
    metricRows.length > 0 ? (leads.find((l) => l.playerId === id)?.leads ?? 0) : null;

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
    query.data
      ? resolveCard(query.data, cardId)
      : query.isError
        ? { state: 'failed' }
        : { state: 'loading' };

  const C = strings.compare;
  // The API writes the notice when a holding midfielder (6) stands beside an 8.
  const roleNotice = query.data?.charts
    .map((c) => c.meta?.['role_notice'])
    .find((n): n is string => typeof n === 'string');
  // The verdict card (built by the API from percentiles) replaces the bare "leads N of M" count.
  const verdictCard = query.data?.charts.find((c) => c.id === 'compare_verdict');
  const verdict =
    verdictCard?.has_data && readVerdictLines(verdictCard).length > 0 ? verdictCard : null;
  const takeaway =
    metricRows.length > 0 && comparedInfo.length >= MIN_COMPARE
      ? C.takeawayLeaders(
          comparedInfo.map((p) => ({
            name: p.name,
            leads: leads.find((l) => l.playerId === p.playerId)?.leads ?? 0,
          })),
          metricRows.length,
        )
      : C.takeawayPrompt;

  return (
    <RadarFocusProvider>
      <div className="space-y-6">
        <header className="space-y-2 border-b-2 border-line pb-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-3xl">{C.title}</h1>
            <ShareButton />
          </div>
          {roleNotice && (
            <p
              role="note"
              data-testid="role-notice"
              className="max-w-prose rounded-board border-2 border-line-strong bg-slate px-3 py-2 text-base text-chalk"
            >
              {roleNotice}
            </p>
          )}
          {verdict ? (
            <VerdictBlock card={verdict} />
          ) : (
            <p className="max-w-prose text-lg leading-snug text-chalk">{takeaway}</p>
          )}
        </header>
        <PlayerPicker
          comp={comp}
          excludeIds={ids}
          max={MAX_COMPARE}
          dataVersion={dataVersion}
          onPick={add}
        />

        {ids.length > 0 && (
          <PlayerCards
            players={ids.map((id) => ({
              playerId: id,
              name: nameOf(id),
              info: comparedInfo.find((p) => p.playerId === id),
              leads: leadsOf(id),
            }))}
            comp={comp}
            totalMetrics={metricRows.length}
            onRemove={remove}
          />
        )}

        {!enough ? (
          <>
            <EmptyState>
              {ids.length === 0
                ? strings.compare.prompt
                : `${strings.compare.needMore(ids.length)} ${strings.compare.prompt}`}
            </EmptyState>
            {ids.length === 0 && suggestions}
          </>
        ) : query.isError && !query.data ? (
          <ErrorState
            title={strings.compare.errorTitle}
            onRetry={() => void query.refetch()}
            retryLabel={strings.compare.retry}
          >
            {strings.compare.errorBody}
          </ErrorState>
        ) : (
          <NarrationScopeProvider
            scope={{
              view: 'compare',
              id: ids[0] as number,
              ids: ids.join(','),
              comp: comp ?? '',
              dataVersion,
            }}
          >
            <div className="space-y-6">
              {/* The radar and the metric list get a grid of their own, so the sticky radar is
                bounded by this row and cannot ride down over the shot maps below. */}
              <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
                <div data-demo="compare" className="min-w-0 bg-board lg:sticky lg:top-20 lg:z-10">
                  <CompareCard
                    id="radar_overlay"
                    state={stateOf('radar_overlay')}
                    onRetry={() => void query.refetch()}
                  />
                </div>
                <CompareCard
                  id="metric_table"
                  state={stateOf('metric_table')}
                  onRetry={() => void query.refetch()}
                />
              </div>
              <CompareCard
                id="shot_maps"
                state={stateOf('shot_maps')}
                onRetry={() => void query.refetch()}
              />
              <CompareCard
                id="compare_context"
                state={stateOf('compare_context')}
                onRetry={() => void query.refetch()}
              />
            </div>
          </NarrationScopeProvider>
        )}
      </div>
    </RadarFocusProvider>
  );
}
