/**
 * The question a visitor would put to Scout Desk on the team's page, asked from the card: the page
 * has no Ask block of its own, and the chat panel would cover the card. The request is the one the
 * panel would send, so the answer is the same, checked against the data.
 */
import { CHAT_PAGE_STARTERS } from '@scoutlens/shared';
import { useEffect, useState } from 'react';
import { AiBadge } from '@/components/ai/AiBadge';
import { limitMessage } from '@/components/ai/api-message';
import { AnswerText } from '@/components/ai/ChatAnswer';
import { buttonClass } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { postChat, type ChatResponse } from '@/lib/api';
import { demoStrings as S } from '@/lib/strings-demo';

export function AskPanel({
  teamId,
  question = CHAT_PAGE_STARTERS.team[1],
  asked,
  onAsk,
}: {
  teamId: number;
  /** Which of a team page's suggested questions; each has its saved answer. */
  question?: string;
  /** Once asked it stays asked, so coming back to the stop asks again by itself. */
  asked: boolean;
  onAsk: () => void;
}) {
  const [answer, setAnswer] = useState<ChatResponse | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    if (!asked) return;
    let wanted = true;
    postChat([{ role: 'user', content: question }], { view: 'team', id: teamId }, 'opposition')
      .then((response) => wanted && setAnswer(response))
      .catch((e: unknown) => wanted && setFailure(limitMessage(e) ?? S.ask.failed));
    return () => {
      wanted = false;
    };
  }, [asked, teamId, question]);

  if (!asked)
    return (
      <button
        type="button"
        data-ask
        data-answer
        onClick={onAsk}
        className={buttonClass('primary', 'md', 'min-h-11 w-full justify-center')}
      >
        {question}
      </button>
    );
  return (
    <div
      role="region"
      aria-live="polite"
      aria-label={S.ask.answer}
      className="space-y-2 rounded-board border-2 border-line-strong bg-slate-2 p-3"
    >
      <p className="text-sm font-bold text-chalk-2">{question}</p>
      {!answer && !failure && (
        <div role="status" aria-label={S.ask.pending} className="space-y-2">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-4/5" />
        </div>
      )}
      {failure && <p className="text-base text-warn">{failure}</p>}
      {answer && (
        <div data-testid="demo-answer" className="space-y-2 text-base">
          <AnswerText response={answer} text={answer.text} />
          <p>
            <AiBadge
              kind={
                answer.insight_source !== 'ai' ? 'computed' : answer.evidenced ? 'evidenced' : 'ai'
              }
            />
          </p>
        </div>
      )}
    </div>
  );
}
