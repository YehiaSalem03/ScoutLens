'use client';

import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import type { Card, Dashboard } from '@scoutlens/shared';
import { NarrationScopeProvider } from '@/components/ai/narration-scope';
import { resolveCard, type CardState } from '@/hooks/resolveCard';
import { fetchTeamDashboard, type TeamWindow } from '@/lib/api';
import { CARD_TAB, teamHref, type TeamTab } from '@/lib/team-params';
import { ActionsPanel } from './ActionsPanel';
import { PressingCard } from './PressingCard';
import { SetPiecesCard } from './SetPiecesCard';
import { StyleRanks } from './StyleRanks';
import { CardSlot } from '@/components/cards/CardSlot';
import { CardVisual } from '@/components/cards/CardVisual';
import { strings } from '@/lib/strings';
import { WeakPositions } from './WeakPositions';
import { WindowSwitch } from './WindowSwitch';
import { XptsTable } from './XptsTable';

/**
 * The dashboard cards of each data tab, in reading order. The points and hero-KPI cards are not
 * here: the page hero shows them (TeamHero), and showing them twice would only repeat the figure.
 */
export const TAB_CARDS: Partial<Record<TeamTab, readonly string[]>> = {
  overview: ['gd_bridge', 'xpts_by_match'],
  insights: ['weak_positions', 'team_style', 'team_pressing', 'set_pieces', 'actions'],
};

/** Cards that take the full width of the two-column grid. */
const WIDE_CARDS: ReadonlySet<string> = new Set(['set_pieces', 'actions']);

/**
 * The cards of one team tab. The dashboard is fetched in the browser (one request shared by every
 * card and both tabs, keyed by data version so a rebuilt database never serves stale cards) so a
 * failed request shows per-card errors with a retry instead of failing the page. `retry`
 * refetches that one request.
 */
export function TeamCards({
  teamId,
  comp,
  window,
  tab,
  dataVersion,
  initialDashboard,
}: {
  teamId: number;
  comp: string;
  window: TeamWindow;
  tab: TeamTab;
  dataVersion: string;
  /** The dashboard the server already fetched for the hero (used on the Overview tab). */
  initialDashboard?: Dashboard | null;
}) {
  const query = useQuery({
    queryKey: ['team-dashboard', dataVersion, teamId, comp, window],
    queryFn: () => fetchTeamDashboard(teamId, comp, window),
    staleTime: Infinity,
    // The hero's dashboard is the Overview one; the other data tab fetches its own on first view.
    ...(initialDashboard && tab === 'overview' ? { initialData: initialDashboard } : {}),
  });
  const stateOf = (id: string): CardState =>
    query.data
      ? resolveCard(query.data, id)
      : query.isError
        ? { state: 'failed' }
        : { state: 'loading' };
  const retry = () => void query.refetch();
  const evidenceHref = (cardId: string) =>
    teamHref(teamId, { comp, tab: CARD_TAB[cardId] ?? 'overview', window, hash: `card-${cardId}` });

  const intro = (id: string): ReactNode => {
    const line = strings.teams.cardIntro[id];
    return line ? (
      <p className="text-sm text-chalk-2" data-testid={`card-intro-${id}`}>
        {line}
      </p>
    ) : null;
  };

  const visuals: Record<string, (card: Card) => ReactNode> = {
    xpts_by_match: (card) => (
      <div className="space-y-3">
        {intro('xpts_by_match')}
        <WindowSwitch teamId={teamId} comp={comp} window={window} />
        <XptsTable card={card} />
      </div>
    ),
    weak_positions: (card) => (
      <div className="space-y-3">
        {intro('weak_positions')}
        <WeakPositions card={card} comp={comp} />
      </div>
    ),
    team_style: (card) => (
      <div className="space-y-3">
        {intro('team_style')}
        <StyleRanks card={card} />
      </div>
    ),
    team_pressing: (card) => (
      <div className="space-y-3">
        {intro('team_pressing')}
        <PressingCard card={card} />
      </div>
    ),
    set_pieces: (card) => (
      <div className="space-y-3">
        {intro('set_pieces')}
        <SetPiecesCard card={card} teamId={teamId} comp={comp} dataVersion={dataVersion} />
      </div>
    ),
    actions: (card) => (
      <div className="space-y-3">
        {intro('actions')}
        <ActionsPanel card={card} comp={comp} evidenceHref={evidenceHref} />
      </div>
    ),
    gd_bridge: (card) => (
      <div className="space-y-3">
        {intro('gd_bridge')}
        <CardVisual card={card} />
      </div>
    ),
  };

  const ids = TAB_CARDS[tab] ?? [];
  return (
    <NarrationScopeProvider scope={{ view: 'team', id: teamId, comp, window, dataVersion }}>
      <div className="grid gap-4 lg:grid-cols-2">
        {ids.map((id) => (
          <div key={id} className={WIDE_CARDS.has(id) ? 'min-w-0 lg:col-span-2' : 'min-w-0'}>
            <CardSlot
              id={id}
              title={strings.teams.cardTitles[id] ?? id}
              state={stateOf(id)}
              onRetry={retry}
              {...(visuals[id] ? { visual: visuals[id] } : {})}
              copy={{
                failedTitle: strings.teams.cardFailedTitle,
                missing: strings.teams.cardMissing,
                failedBody: strings.teams.cardFailedBody,
                retry: strings.teams.cardRetry,
              }}
            />
          </div>
        ))}
      </div>
    </NarrationScopeProvider>
  );
}
