'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { MessageCircle } from 'lucide-react';
import { DataCard } from '@/components/cards/DataCard';
import { Button } from '@/components/ui/Button';
import { Textarea } from '@/components/ui/Input';
import { postChat, type ChatContext, type ChatMessage, type ChatResponse } from '@/lib/api';
import { strings } from '@/lib/strings';
import { AiBadge, type AiBadgeKind } from './AiBadge';
import { CHAT_TOGGLE_EVENT } from './chat-events';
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
    const toggle = () => setOpen((v) => !v);
    window.addEventListener(CHAT_TOGGLE_EVENT, toggle);
    return () => window.removeEventListener(CHAT_TOGGLE_EVENT, toggle);
  }, []);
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
      {/* Phones have no floating button (it would cover the page); the top bar's chat button toggles the drawer. */}
      <div className="hidden md:block">
      <Button
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
        icon={<MessageCircle aria-hidden="true" className="size-4" />}
        className="fixed bottom-4 right-4 z-40 rounded-full border-ai-accent text-ai-accent shadow-lg"
      >
        {open ? strings.chat.close : strings.chat.open}
      </Button>
      </div>
      {open && (
        <aside
          id={panelId}
          role="dialog"
          aria-label={strings.chat.title}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setOpen(false);
          }}
          className="fixed inset-x-2 bottom-2 top-16 z-40 flex flex-col rounded-lg border border-line bg-surface shadow-xl md:inset-x-auto md:bottom-16 md:right-4 md:top-auto md:max-h-[75vh] md:w-[min(28rem,calc(100vw-2rem))]"
        >
          <header className="flex items-start justify-between gap-2 border-b border-line p-3">
            <div>
              <h2 className="font-medium">{strings.chat.title}</h2>
              <p className="text-xs text-ink-muted">{strings.chat.subtitle}</p>
            </div>
            {turns.length > 0 && (
              <Button variant="ghost" size="sm" onClick={() => setTurns([])}>
                {strings.chat.clear}
              </Button>
            )}
          </header>
          <div className="flex-1 space-y-3 overflow-y-auto p-3 text-sm" aria-live="polite" data-testid="chat-log">
            {turns.length === 0 && (
              <ul className="space-y-1">
                {strings.chat.suggestions.map((s) => (
                  <li key={s}>
                    <Button size="sm" onClick={() => void ask(s)} className="w-full justify-start text-left text-xs">
                      {s}
                    </Button>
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
            <Textarea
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
              className="resize-none bg-canvas"
            />
            <div className="mt-2 flex items-center justify-between">
              <span className="text-xs text-ink-muted">{strings.chat.maxLength}</span>
              <Button type="submit" size="sm" disabled={pending || draft.trim().length === 0}>
                {strings.chat.send}
              </Button>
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
            <DataCard key={`${c.id}-${i}`} card={c} />
          ))}
        </div>
      )}
      {r && <ToolTrace tools={r.tools_used} />}
    </div>
  );
}
