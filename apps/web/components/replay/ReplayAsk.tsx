'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { AskAbout } from '@/components/ai/AskAbout';

const MatchCtx = createContext<number | null>(null);

/** Tells the replay panels which match they belong to, so each can ask Scout Desk about itself. */
export function ReplayMatchProvider({
  matchId,
  children,
}: {
  matchId: number;
  children: ReactNode;
}) {
  return <MatchCtx.Provider value={matchId}>{children}</MatchCtx.Provider>;
}

/** The "Ask Scout Desk about this" menu of one replay panel; `title` is the panel's visible heading. */
export function ReplayAsk({ cardId, title }: { cardId: string; title: string }) {
  const matchId = useContext(MatchCtx);
  return (
    <AskAbout
      cardId={cardId}
      title={title}
      {...(matchId === null ? {} : { scope: { view: 'match' as const, id: matchId } })}
    />
  );
}
