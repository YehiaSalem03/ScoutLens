'use client';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { DataCard } from '@/components/cards/DataCard';
import { Button } from '@/components/ui/Button';
import { Textarea } from '@/components/ui/Input';
import { streamInvestigate, type ChatResponse, type InvestigateEvent } from '@/lib/api';
import { strings } from '@/lib/strings';
import { AiBadge, type AiBadgeKind } from './AiBadge';
import { isLimit, limitMessage } from './api-message';
import { FactText } from './FactText';

/** Mirrors the API: a question is at most 500 characters. */
const MAX_QUESTION_CHARS = 500;

type Step = Extract<InvestigateEvent, { type: 'step' }>;
type Phase = 'idle' | 'running' | 'done' | 'cancelled' | 'failed' | 'throttled';

function badgeKind(r: ChatResponse): AiBadgeKind {
  if (r.insight_source !== 'ai') return 'computed';
  return r.evidenced ? 'evidenced' : 'ai';
}

/**
 * The Investigate tab: ask where a team's season changed and watch each tool call arrive as it
 * happens (NDJSON), then read the answer.
 *
 * Design position: the steps are the product, not decoration. They show only tool names and
 * outcomes, never data, so the trace cannot carry a figure past the placeholder layer. The answer
 * is the same grounded text as everywhere else (`FactText`, `--ai-accent`, an AI or Computed
 * badge): when the model is off or rejected, the API sends the flagged steps listed and the badge
 * says Computed. Stopping aborts the fetch, which the server sees as a closed connection and stops
 * spending model calls.
 */
export function InvestigatePanel({ teamId, comp }: { teamId: number; comp?: string | undefined }) {
  const [question, setQuestion] = useState('');
  const [phase, setPhase] = useState<Phase>('idle');
  const [steps, setSteps] = useState<Step[]>([]);
  const [answer, setAnswer] = useState<ChatResponse | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const inputId = useId();

  // Leaving the tab ends the request, so a closed page never keeps a model loop running.
  useEffect(() => () => abort.current?.abort(), []);

  async function run(text: string): Promise<void> {
    if (phase === 'running') return;
    const controller = new AbortController();
    abort.current = controller;
    setPhase('running');
    setSteps([]);
    setAnswer(null);
    setErrorText(null);
    let finished = false;
    try {
      await streamInvestigate(
        {
          team_id: teamId,
          ...(comp ? { comp } : {}),
          ...(text.trim() ? { question: text.trim() } : {}),
        },
        (event) => {
          if (event.type === 'step') setSteps((prev) => [...prev, event]);
          else if (event.type === 'answer') {
            finished = true;
            setAnswer(event.response);
            setPhase('done');
          } else if (event.type === 'error') {
            finished = true;
            setErrorText(event.message);
            setPhase('failed');
          }
        },
        controller.signal,
      );
      if (!finished) {
        setErrorText(strings.teams.investigate.noAnswer);
        setPhase('failed');
      }
    } catch (e) {
      if (controller.signal.aborted) setPhase('cancelled');
      else if (isLimit(e)) {
        setErrorText(limitMessage(e) ?? strings.teams.investigate.throttled);
        setPhase('throttled');
      } else {
        setErrorText(strings.teams.investigate.failed);
        setPhase('failed');
      }
    }
  }

  function onSubmit(e: FormEvent): void {
    e.preventDefault();
    void run(question);
  }

  const t = strings.teams.investigate;
  const running = phase === 'running';
  return (
    <section data-testid="tab-investigate" aria-labelledby={`${inputId}-h`} className="space-y-4">
      <header>
        <h2 id={`${inputId}-h`} className="font-medium">
          {t.title}
        </h2>
        <p className="text-sm text-chalk-2">{t.body}</p>
      </header>
      <form onSubmit={onSubmit} className="space-y-2">
        <label htmlFor={inputId} className="block text-sm">
          {t.questionLabel}
        </label>
        <Textarea
          id={inputId}
          value={question}
          maxLength={MAX_QUESTION_CHARS}
          rows={2}
          placeholder={t.questionPlaceholder}
          disabled={running}
          onChange={(e) => setQuestion(e.target.value)}
          className="resize-none bg-board"
        />
        <div className="flex flex-wrap items-center gap-2">
          {running ? (
            <Button size="sm" onClick={() => abort.current?.abort()}>
              {t.cancel}
            </Button>
          ) : (
            <Button type="submit" size="sm" className="border-chalk-2 text-chalk-2">
              {t.start}
            </Button>
          )}
          {!running &&
            t.suggestions.map((s) => (
              <Button key={s} size="sm" onClick={() => setQuestion(s)} className="text-sm">
                {s}
              </Button>
            ))}
        </div>
      </form>

      <div aria-live="polite" className="space-y-3">
        {running && <p className="text-sm text-chalk-2">{t.running}</p>}
        {steps.length > 0 && (
          <ol
            aria-label={t.stepsLabel}
            data-testid="investigate-steps"
            className="list-decimal space-y-0.5 pl-5 text-sm text-chalk-2"
          >
            {steps.map((s) => (
              <li key={s.n}>
                <code>{s.tool}</code>
                {s.handle ? <span> ({s.handle})</span> : null}: {s.ok ? t.stepOk : t.stepFailed}.{' '}
                {s.note}
              </li>
            ))}
          </ol>
        )}
        {phase === 'cancelled' && <p className="text-sm text-warn">{t.cancelled}</p>}
        {(phase === 'failed' || phase === 'throttled') && errorText && (
          <p role="alert" className="text-sm text-warn">
            {errorText}
          </p>
        )}
        {answer && <Answer response={answer} />}
      </div>
    </section>
  );
}

function Answer({ response: r }: { response: ChatResponse }) {
  const ai = r.insight_source === 'ai';
  return (
    <div data-testid="investigate-answer" className="space-y-2 text-sm">
      <p>
        {ai ? <FactText template={r.template} facts={r.facts} /> : r.text}{' '}
        <AiBadge
          kind={badgeKind(r)}
          {...(ai
            ? { hint: r.insight_basis }
            : r.reason
              ? { hint: strings.teams.investigate.unavailable(r.reason) }
              : {})}
        />
      </p>
      {!r.available && r.reason && (
        <p data-testid="investigate-reason" className="text-chalk-2">
          {r.reason}
        </p>
      )}
      {r.caveats.length > 0 && (
        <ul aria-label={strings.teams.investigate.caveatLabel} className="text-sm text-chalk-2">
          {r.caveats.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      )}
      {r.cards.length > 0 && (
        <div className="space-y-2">
          {r.cards.map((c, i) => (
            <DataCard key={`${c.id}-${i}`} card={c} noAsk />
          ))}
        </div>
      )}
    </div>
  );
}
