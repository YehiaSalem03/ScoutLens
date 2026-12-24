'use client';

import { useState } from 'react';
import { AiBadge } from '@/components/ai/AiBadge';
import { limitMessage } from '@/components/ai/api-message';
import { CHAT_TOGGLE_EVENT } from '@/components/ai/chat-events';
import { FactText } from '@/components/ai/FactText';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { postChat, type ChatPersona, type ChatResponse } from '@/lib/api';
import { strings } from '@/lib/strings';

/**
 * Home's third way in: one suggested question with its grounded answer right under it. The
 * answer is the same checked text the Scout Desk panel shows, and the panel can continue it.
 */
export function HomeAsk({ question, persona }: { question: string; persona: ChatPersona }) {
  const [answer, setAnswer] = useState<ChatResponse | null>(null);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const A = strings.home.entries.ask;

  async function ask(): Promise<void> {
    if (pending) return;
    setAnswer(null);
    setFailure(null);
    setPending(true);
    try {
      setAnswer(await postChat([{ role: 'user', content: question }], undefined, persona));
    } catch (e) {
      setFailure(limitMessage(e) ?? A.failed);
    } finally {
      setPending(false);
    }
  }

  const ai = answer?.insight_source === 'ai';
  return (
    <div className="space-y-3">
      <p className="text-base text-chalk-2">“{question}”</p>
      <Button size="md" variant="secondary" disabled={pending} onClick={() => void ask()}>
        {A.cta}
      </Button>
      <div aria-live="polite" role="region" aria-label={A.answerLabel} className="space-y-2">
        {pending && (
          <div role="status" aria-label={A.pending} className="space-y-2">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-4/5" />
          </div>
        )}
        {failure && (
          <p role="alert" className="text-base text-warn">
            {failure}
          </p>
        )}
        {answer && (
          <>
            <p data-testid="home-ask-answer" className="text-base leading-snug">
              {ai ? <FactText template={answer.template} facts={answer.facts} /> : answer.text}{' '}
              <AiBadge kind={ai ? (answer.evidenced ? 'evidenced' : 'ai') : 'computed'} />
            </p>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => window.dispatchEvent(new Event(CHAT_TOGGLE_EVENT))}
            >
              {A.openDesk}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
