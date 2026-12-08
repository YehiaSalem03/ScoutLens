'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { ChartCard } from '@/components/cards/ChartCard';
import { postChat, type ChatContext, type ChatMessage, type ChatResponse } from '@/lib/api';
import { strings } from '@/lib/strings';
import { AiBadge, type AiBadgeKind } from './AiBadge';
import { FactText } from './FactText';
import { ToolTrace } from './ToolTrace';

/** Mirrors the API: a question is at most 500 characters and the conversation at most 6 messages. */
const MAX_QUESTION_CHARS = 500;
const MAX_HISTORY = 6;

interface Turn {
  role: 'user' | 'assistant';
  content: string;
  response?: ChatResponse;
}

/** Which page the drawer is open on, so "this player" resolves; ids only, never names. */
export function contextFromPath(path: string | null): ChatContext | undefined {
  if (!path) return undefined;
  const parts = path.split('?')[0]?.split('/').filter(Boolean) ?? [];
  const id = Number(parts[1]);
  const hasId = Number.isInteger(id) && id > 0;
  const [section, , sub] = parts;
  if (parts.length === 0) return { view: 'home' };
  if (section === 'players' && hasId) return { view: sub === 'similar' ? 'similar' : sub === 'report' ? 'report' : 'player', id };
  if (section === 'teams' && hasId) return { view: 'team', id };
  if (section === 'compare') return { view: 'compare' };
  if (section === 'shortlist') return { view: 'shortlist' };
  if (section === 'squad-lab') return { view: 'squad_lab' };
  if (section === 'matches') return { view: 'replay' };
  return undefined;
}

function badgeKind(r: ChatResponse): AiBadgeKind {
  if (r.insight_source !== 'ai') return 'computed';
  return r.evidenced ? 'evidenced' : 'ai';
}

/**
 * The global analyst drawer. Stateless on the server: the conversation lives here and the last
 * six messages are resent each turn (PLAN section 4). AI text renders with each placeholder as a
 * hoverable evidence value in `--ai-accent`; when the model is off, rejected or over budget the
 * reply is a computed notice with a `Computed` badge, so the drawer never shows model text that
 * failed the grounding gates.
 */
export function ChatDrawer() {
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState('');
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const pathname = usePathname();
  const panelId = useId();
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);
  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: 'end' });
  }, [turns, pending]);

  async function ask(question: string): Promise<void> {
    const text = question.trim();
    if (!text || pending) return;
    const next: Turn[] = [...turns, { role: 'user', content: text }];
    setTurns(next);
    setDraft('');
    setFailed(false);
    setPending(true);
    try {
      const history: ChatMessage[] = next.slice(-MAX_HISTORY).map((t) => ({ role: t.role, content: t.content }));
      const response = await postChat(history, contextFromPath(pathname));
      setTurns([...next, { role: 'assistant', content: response.text, response }]);
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }

  function onSubmit(e: FormEvent): void {
    e.preventDefault();
    void ask(draft);
  }

  return (
    <div className="print:hidden">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
        className="fixed bottom-4 right-4 z-40 rounded-full border border-ai-accent bg-surface px-4 py-2 text-sm font-medium text-ai-accent shadow-lg hover:bg-surface-raised"
      >
        {open ? strings.chat.close : strings.chat.open}
      </button>
      {open && (
        <aside
          id={panelId}
          role="dialog"
          aria-label={strings.chat.title}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setOpen(false);
          }}
          className="fixed bottom-16 right-4 z-40 flex max-h-[75vh] w-[min(28rem,calc(100vw-2rem))] flex-col rounded-lg border border-line bg-surface shadow-xl"
        >
          <header className="flex items-start justify-between gap-2 border-b border-line p-3">
            <div>
              <h2 className="font-medium">{strings.chat.title}</h2>
              <p className="text-xs text-ink-muted">{strings.chat.subtitle}</p>
            </div>
            {turns.length > 0 && (
              <button type="button" onClick={() => setTurns([])} className="text-xs underline">
                {strings.chat.clear}
              </button>
            )}
          </header>
          <div className="flex-1 space-y-3 overflow-y-auto p-3 text-sm" aria-live="polite" data-testid="chat-log">
            {turns.length === 0 && (
              <ul className="space-y-1">
                {strings.chat.suggestions.map((s) => (
                  <li key={s}>
                    <button type="button" onClick={() => void ask(s)} className="w-full rounded-md border border-line px-2 py-1 text-left text-xs hover:bg-surface-raised">
                      {s}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {turns.map((t, i) => (
              <Message key={i} turn={t} />
            ))}
            {pending && <p className="text-xs text-ink-muted">{strings.chat.sending}</p>}
            {failed && (
              <p role="alert" className="text-xs text-warning">
                {strings.chat.failed}
              </p>
            )}
            <div ref={endRef} />
          </div>
          <form onSubmit={onSubmit} className="border-t border-line p-3">
            <label htmlFor={`${panelId}-q`} className="sr-only">
              {strings.chat.inputLabel}
            </label>
            <textarea
              id={`${panelId}-q`}
              ref={inputRef}
              value={draft}
              maxLength={MAX_QUESTION_CHARS}
              rows={2}
              placeholder={strings.chat.placeholder}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void ask(draft);
                }
              }}
              className="w-full resize-none rounded-md border border-line bg-canvas p-2 text-sm"
            />
            <div className="mt-2 flex items-center justify-between">
              <span className="text-xs text-ink-muted">{strings.chat.maxLength}</span>
              <button type="submit" disabled={pending || draft.trim().length === 0} className="rounded-md border border-line px-3 py-1 text-sm hover:bg-surface-raised disabled:opacity-60">
                {strings.chat.send}
              </button>
            </div>
          </form>
        </aside>
      )}
    </div>
  );
}

function Message({ turn }: { turn: Turn }) {
  if (turn.role === 'user') {
    return (
      <div>
        <p className="text-xs font-medium text-ink-muted">{strings.chat.you}</p>
        <p>{turn.content}</p>
      </div>
    );
  }
  const r = turn.response;
  const ai = r?.insight_source === 'ai';
  return (
    <div data-testid="chat-answer">
      <p className="text-xs font-medium text-ink-muted">{strings.chat.analyst}</p>
      <p>
        {ai && r ? <FactText template={r.template} facts={r.facts} /> : turn.content}{' '}
        {r && (
          <AiBadge
            kind={badgeKind(r)}
            {...(ai ? { hint: r.insight_basis } : r.reason ? { hint: strings.chat.unavailable(r.reason) } : {})}
          />
        )}
      </p>
      {r && r.caveats.length > 0 && (
        <ul aria-label={strings.chat.caveatLabel} className="mt-1 text-xs text-ink-muted">
          {r.caveats.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      )}
      {r && r.cards.length > 0 && (
        <div className="mt-2 space-y-2">
          {r.cards.map((c, i) => (
            <ChartCard key={`${c.id}-${i}`} card={c} />
          ))}
        </div>
      )}
      {r && <ToolTrace tools={r.tools_used} />}
    </div>
  );
}
