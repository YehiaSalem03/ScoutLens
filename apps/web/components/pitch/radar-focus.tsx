'use client';

import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

interface RadarFocus {
  /** Index of the radar series to keep bright; null = none picked, all at full strength. */
  focused: number | null;
  setFocused: (index: number | null) => void;
}

const NONE: RadarFocus = { focused: null, setFocused: () => {} };
const Ctx = createContext<RadarFocus>(NONE);

/** Lets something outside the radar (a player card) pick which overlay to look at. */
export function RadarFocusProvider({ children }: { children: ReactNode }) {
  const [focused, setFocused] = useState<number | null>(null);
  const value = useMemo(() => ({ focused, setFocused }), [focused]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useRadarFocus(): RadarFocus {
  return useContext(Ctx);
}
