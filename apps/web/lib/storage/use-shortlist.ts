'use client';

import { useSyncExternalStore } from 'react';
import { shortlistStore, type ShortlistSnapshot } from './shortlist-store';

/** Subscribes a component to the shortlist. The server snapshot is empty, so hydration never mismatches. */
export function useShortlist(): ShortlistSnapshot {
  return useSyncExternalStore(
    shortlistStore.subscribe,
    shortlistStore.getSnapshot,
    shortlistStore.getServerSnapshot,
  );
}
