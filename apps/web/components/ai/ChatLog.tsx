'use client';

/** The conversation: starter questions, the turns, and what the running question has done so far. */
import type { CSSProperties, Ref } from 'react';
import { Button } from '@/components/ui/Button';
import { isFromEarlierBuild } from '@/lib/storage/chat-store';
import { strings } from '@/lib/strings';
import { ChatAnswer } from './ChatAnswer';
import type { LiveStep, Turn } from './useChatSession';

export function ChatLog({
  ref,
  turns,
  starters,
  version,
  pending,
  writing,
  slow,
  liveSteps,
  stopped,
  failure,
  onAsk,
}: {
  ref: Ref<HTMLDivElement>;
  turns: readonly Turn[];
  starters: readonly string[];
  version: string | null;
  pending: boolean;
  writing: boolean;
  slow: boolean;
  liveSteps: readonly LiveStep[];
  stopped: boolean;
  failure: string | null;
  onAsk: (question: string) => void;
}) {
  return (
    <div
      ref={ref}
      className="relative min-h-0 flex-1 space-y-3 overflow-y-auto p-3 text-base"
      aria-live="polite"
      data-testid="chat-log"
    >
      {turns.length === 0 && (
        <ul className="space-y-1" data-testid="chat-starters">
          {starters.map((s) => (
            <li key={s}>
              <Button size="sm" onClick={() => onAsk(s)} className="w-full justify-start text-left">
                {s}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {turns.map((t, i) =>
        t.role === 'user' ? (
          <div key={i} data-question="">
            <p className="text-sm font-medium text-chalk-2">{strings.chat.you}</p>
            <p className="break-words whitespace-pre-line">{t.content}</p>
          </div>
        ) : (
          <ChatAnswer
            key={i}
            content={t.content}
            response={t.response}
            animate={t.animate}
            earlierBuild={isFromEarlierBuild(t, version)}
            onFollowUp={i === turns.length - 1 && !pending ? onAsk : undefined}
          />
        ),
      )}
      {pending && <LiveProgress writing={writing} slow={slow} steps={liveSteps} />}
      {stopped && (
        <p data-testid="chat-stopped" className="text-sm text-warn">
          {strings.chat.stopped}
        </p>
      )}
      {failure && (
        <p role="alert" className="text-sm text-warn">
          {failure}
        </p>
      )}
    </div>
  );
}

function LiveProgress({
  writing,
  slow,
  steps,
}: {
  writing: boolean;
  slow: boolean;
  steps: readonly LiveStep[];
}) {
  return (
    <div data-testid="chat-live">
      <p className="text-sm text-chalk-2">
        {writing ? strings.chat.writing : strings.chat.sending}
      </p>
      {slow && <p className="mt-1 text-sm text-chalk-2">{strings.chat.slow}</p>}
      {steps.length > 0 && (
        <ol
          aria-label={strings.chat.stepsLabel}
          data-testid="chat-live-steps"
          className="mt-1 list-decimal space-y-0.5 pl-5 text-sm text-chalk-2"
        >
          {steps.map((s, i) => (
            <li key={s.n} className="sl-step-in" style={{ '--i': i } as CSSProperties}>
              {strings.chat.stepLabels[s.tool] ?? strings.chat.stepFallback}
              {s.ok ? '' : ` (${strings.chat.stepNoResult})`}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
