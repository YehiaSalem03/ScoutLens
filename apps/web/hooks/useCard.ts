'use client';

/**
 * Card data hooks for the player profile.
 *
 * Design position: card states live in resolveCard.ts (shared with the server shell). Query keys carry the data version (`dv`) so a rebuilt
 * database never serves a stale card; within one version results never go stale.
 */
import { useMutation, useQuery } from '@tanstack/react-query';
import type { Dashboard } from '@scoutlens/shared';
import {
  fetchNarration,
  fetchPitchCard,
  fetchPlayerDashboard,
  fetchWhy,
  type CardScope,
  type PitchKind,
} from '@/lib/api';

export function useDashboard(args: {
  playerId: number;
  comp: string;
  dataVersion: string;
  initial: Dashboard | null;
}) {
  return useQuery({
    queryKey: ['player-dashboard', args.dataVersion, args.playerId, args.comp],
    queryFn: () => fetchPlayerDashboard(args.playerId, args.comp),
    initialData: args.initial ?? undefined,
    staleTime: Infinity,
  });
}

/** One lazy pitch card: nothing is requested until its tab is first opened (`enabled`). */
export function usePitchCard(args: {
  playerId: number;
  kind: PitchKind;
  comp: string;
  dataVersion: string;
  enabled: boolean;
}) {
  return useQuery({
    queryKey: ['player-pitch', args.dataVersion, args.playerId, args.comp, args.kind],
    queryFn: () => fetchPitchCard(args.playerId, args.kind, args.comp),
    enabled: args.enabled,
    staleTime: Infinity,
  });
}

/**
 * A card's AI commentary, fetched after its figures (PLAN section 4: figures first, then narration).
 * `retry: false` because the API already degrades to deterministic text with HTTP 200; a failure here
 * is a network problem and the card simply keeps its computed insight. Five-minute stale time.
 */
export function useNarration(args: {
  scope: CardScope;
  dataVersion: string;
  cardId: string;
  enabled: boolean;
}) {
  const { scope, dataVersion, cardId } = args;
  return useQuery({
    queryKey: [
      'narration',
      dataVersion,
      scope.view,
      scope.id,
      scope.comp,
      scope.window ?? '',
      scope.ids ?? '',
      cardId,
    ],
    queryFn: () => fetchNarration(scope, cardId),
    enabled: args.enabled,
    retry: false,
    staleTime: 5 * 60 * 1000,
  });
}

/** "Ask why" is user-initiated, so it is a mutation rather than a query. */
export function useAskWhy(args: { scope: CardScope; cardId: string }) {
  return useMutation({
    mutationFn: (question?: string) => fetchWhy(args.scope, args.cardId, question),
    retry: false,
  });
}

export { resolveCard, type CardState } from './resolveCard';
