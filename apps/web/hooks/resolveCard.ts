/**
 * Which state a profile card is in. Deliberately NOT in useCard.ts: that file is a client module,
 * and the server-rendered profile shell calls this too (a server component cannot call a
 * function exported from a 'use client' file).
 *
 * A card is loading, ready, failed (the server named it in `failed_charts`, or the request
 * failed) or missing (neither returned nor reported: a contract bug worth a visible message,
 * not a silent hole).
 */
import type { Card, Dashboard } from '@scoutlens/shared';

export type CardState =
  | { state: 'loading' }
  | { state: 'ready'; card: Card }
  | { state: 'failed' }
  | { state: 'missing' };

export function resolveCard(dashboard: Dashboard | undefined, id: string): CardState {
  if (!dashboard) return { state: 'loading' };
  if (dashboard.failed_charts.includes(id)) return { state: 'failed' };
  const card = dashboard.charts.find((c) => c.id === id);
  return card ? { state: 'ready', card } : { state: 'missing' };
}
