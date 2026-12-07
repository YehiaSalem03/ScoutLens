'use client';

/**
 * Card data hooks for the player profile.
 *
 * Design position: card states live in resolveCard.ts (shared with the server shell). Query keys carry the data version (`dv`) so a rebuilt
 * database never serves a stale card; within one version results never go stale.
 */
import { useQuery } from '@tanstack/react-query';
import type { Dashboard } from '@scoutlens/shared';
import {
  fetchPitchCard,
  fetchPlayerDashboard,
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

export { resolveCard, type CardState } from './resolveCard';
