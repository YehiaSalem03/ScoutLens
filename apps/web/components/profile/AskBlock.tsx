'use client';

import { CHAT_PAGE_STARTERS } from '@scoutlens/shared';
import { useState } from 'react';
import { AiBadge } from '@/components/ai/AiBadge';
import { limitMessage } from '@/components/ai/api-message';
import { CHAT_TOGGLE_EVENT } from '@/components/ai/chat-events';
import { FactText } from '@/components/ai/FactText';
import { Skeleton } from '@/components/ui/Skeleton';
import { Button } from '@/components/ui/Button';
import { postChat, type ChatResponse } from '@/lib/api';
import { strings } from '@/lib/strings';

/**
 * An inline Ask block for one player: the starter questions are about "this player" (the request
 * carries the player id, so that resolves) and the answer appears right under them. The same
 * conversation can continue in the Scout Desk panel. Answers come back already grounded: a
 * model-written one renders with its evidence figures, anything else is the computed text.
 */
export function AskBlock({ playerId }: { playerId: number }) {
  const [question, setQuestion] = useState<string | null>(null);
  const [answer, setAnswer] = useState<ChatResponse | null>(null);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const A = strings.profile.ask;

  async function ask(q: string): Promise<void> {
    if (pending) return;
    setQuestion(q);
    setAnswer(null);
    setFailure(null);
    setPending(true);
    try {
      setAnswer(
        await postChat(
          [{ role: 'user', content: q }],
          { view: 'player', id: playerId },
          'scouting',
        ),
      );
    } catch (e) {
      setFailure(limitMessage(e) ?? A.failed);
    } finally {
      setPending(false);
    }
  }

  const ai = answer?.insight_source === 'ai';
  return (
    <div
      data-testid="ask-block"
      data-demo="ask"
      data-demo-done={answer || failure ? '' : undefined}
      className="grid gap-6 rounded-board bg-slate p-5 md:grid-cols-2 md:p-8"
    >
      <div className="space-y-3">
        <p className="max-w-prose text-base text-chalk-2">{A.intro}</p>
        <ul aria-label={A.startersLabel} className="flex flex-wrap gap-2">
          {CHAT_PAGE_STARTERS.player.map((s) => (
            <li key={s}>
              <button
                type="button"
                aria-pressed={question === s}
                data-demo={s === CHAT_PAGE_STARTERS.player[2] ? 'ask-weakest' : undefined}
                disabled={pending}
                onClick={() => void ask(s)}
                className="rounded-token border border-dashed border-line-strong px-3 py-1.5 text-start text-sm text-chalk transition-colors duration-(--dur-1) hover:bg-slate-2 aria-pressed:border-solid aria-pressed:bg-slate-2 disabled:opacity-60"
              >
                {s}
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div
        aria-live="polite"
        aria-label={A.answerLabel}
        role="region"
        data-demo="ask-answer"
        className="min-h-16 space-y-2"
      >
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
            <p data-testid="ask-answer" className="text-lg leading-snug">
              {ai ? <FactText template={answer.template} facts={answer.facts} /> : answer.text}{' '}
              <AiBadge kind={ai ? (answer.evidenced ? 'evidenced' : 'ai') : 'computed'} />
            </p>
            {!answer.available && answer.reason && (
              <p data-testid="ask-reason" className="text-sm text-chalk-2">
                {answer.reason}
              </p>
            )}
            {answer.caveats.length > 0 && (
              <ul className="text-sm text-chalk-2">
                {answer.caveats.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            )}
          </>
        )}
        {(answer || failure) && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => window.dispatchEvent(new Event(CHAT_TOGGLE_EVENT))}
          >
            {A.openDesk}
          </Button>
        )}
      </div>
    </div>
  );
}
