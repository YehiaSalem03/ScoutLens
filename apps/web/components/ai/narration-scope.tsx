'use client';

import { createContext, useContext, type ReactNode } from 'react';
import type { CardScope } from '@/lib/api';

export interface NarrationScope extends CardScope {
  /** Part of every query key, so a rebuilt database never serves a stale narration. */
  dataVersion: string;
}

const Ctx = createContext<NarrationScope | null>(null);

/**
 * Tells the cards below which dashboard they belong to, so each can ask the API for its own
 * commentary. Absent on screens that do not narrate (compare, report): cards there render the
 * computed insight exactly as before.
 */
export function NarrationScopeProvider({
  scope,
  children,
}: {
  scope: NarrationScope;
  children: ReactNode;
}) {
  return <Ctx.Provider value={scope}>{children}</Ctx.Provider>;
}

export function useNarrationScope(): NarrationScope | null {
  return useContext(Ctx);
}
