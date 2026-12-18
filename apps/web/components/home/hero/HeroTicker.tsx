'use client';

import { Ticker } from '@/components/motion/Ticker';

const points = (n: number) => n.toFixed(1);
const grouped = (n: number) => n.toLocaleString('en-GB');

/**
 * A number on the home hero that rolls up to its real value. The formatter lives here because a
 * function cannot be passed from the server-rendered board to the client `Ticker`.
 */
export function HeroTicker({ value, kind }: { value: number; kind: 'points' | 'count' }) {
  return kind === 'points' ? (
    <Ticker
      value={value}
      format={points}
      options={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }}
      className="tabular-nums"
    />
  ) : (
    <Ticker value={value} format={grouped} options={{ useGrouping: true }} />
  );
}
