'use client';

import { Ticker } from '@/components/motion/Ticker';

const oneDecimal = (n: number) => n.toFixed(1);

/**
 * A figure of the goals-from-expected tally that rolls up to its real value. The formatter lives
 * here because a function cannot be passed from the server-rendered header to the client `Ticker`.
 * `goals` counts whole goals; `xg` shows one decimal, the same text `toFixed(1)` gave before.
 */
export function TallyTicker({ value, kind }: { value: number; kind: 'goals' | 'xg' }) {
  return kind === 'xg' ? (
    <Ticker
      value={value}
      format={oneDecimal}
      options={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }}
      className="tabular-nums"
    />
  ) : (
    <Ticker value={value} />
  );
}
