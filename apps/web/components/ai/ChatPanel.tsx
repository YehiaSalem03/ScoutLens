'use client';

import { X } from 'lucide-react';
import { m } from 'motion/react';
import { usePathname } from 'next/navigation';
import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type FormEvent,
} from 'react';
import { DataCard } from '@/components/cards/DataCard';
import { Button, IconButton } from '@/components/ui/Button';
import { Dialog, DialogClose, DialogTitle } from '@/components/ui/Dialog';
import { Textarea } from '@/components/ui/Input';
import {
  fetchMeta,
  postChat,
  streamChat,
  type ChatContext,
  type ChatFocus,
  type ChatMessage,
  type ChatPersona,
  type ChatResponse,
  type ChatStreamEvent,
} from '@/lib/api';
import { spring } from '@/lib/motion';
import { chatStore, isFromEarlierBuild, type ChatTurn } from '@/lib/storage/chat-store';
import { strings } from '@/lib/strings';
import { AiBadge, type AiBadgeKind } from './AiBadge';
import { isLimit, limitMessage } from './api-message';
import {
  ASK_CARD_EVENT,
  CHAT_TOGGLE_EVENT,
  type AskCardDetail,
  type AskScope,
} from './chat-events';
import { FactText } from './FactText';
import { ToolTrace } from './ToolTrace';

/** Mirrors the API: a question is at most 500 characters and the conversation at most 6 messages. */
const MAX_QUESTION_CHARS = 500;
const MAX_HISTORY = 6;
/** From this width the panel docks beside the content; narrower, it is a sheet over it. */
const DOCK_QUERY = '(min-width: 80rem)';

/** `animate` marks an answer that just arrived, so it is typed out once and never again on a reload. */
type Turn = ChatTurn & { animate?: boolean };
type LiveStep = Extract<ChatStreamEvent, { type: 'step' }>;

/** The typewriter is decoration: skipped under reduced motion, and where motion cannot be asked about. */
function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia !== 'function' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** How much of `text` to show: all of it unless `enabled`, then a few characters at a time. */
function useTypewriter(text: string, enabled: boolean): number {
  const [shown, setShown] = useState(0);
  const done = shown >= text.length;
  useEffect(() => {
    if (!enabled || done) return;
    const id = window.setInterval(() => setShown((n) => n + 5), 20);
    return () => window.clearInterval(id);
  }, [enabled, done]);
  return enabled ? Math.min(shown, text.length) : text.length;
}

/** Which page the panel is open on, so "this player" resolves; ids only, never names. */
export function contextFromPath(path: string | null): ChatContext | undefined {
  if (!path) return undefined;
  const parts = path.split('?')[0]?.split('/').filter(Boolean) ?? [];
  const id = Number(parts[1]);
  const hasId = Number.isInteger(id) && id > 0;
  const [section, , sub] = parts;
  if (parts.length === 0) return { view: 'home' };
  if (section === 'players' && hasId)
    return { view: sub === 'similar' ? 'similar' : sub === 'report' ? 'report' : 'player', id };
  if (section === 'teams' && hasId) return { view: 'team', id };
  if (section === 'compare') return { view: 'compare' };
  if (section === 'shortlist') return { view: 'shortlist' };
  if (section === 'squad-lab') return { view: 'squad_lab' };
  if (section === 'matches') return { view: 'replay' };
  return undefined;
}

const PERSONAS: readonly ChatPersona[] = ['scouting', 'opposition', 'match', 'season'];

/** The framing a page suggests until the user picks one: a team page is about an opponent, a match page about matches. */
export function defaultPersona(context: ChatContext | undefined): ChatPersona {
  if (context?.view === 'team') return 'opposition';
  if (context?.view === 'replay') return 'match';
  return 'scouting';
}

/**
 * Starter questions: on a player or team page they are about "this player" or "this team" (the
 * request carries the page's id, so that resolves); anywhere else, or once a persona is picked,
 * they come from the persona.
 */
export function startersFor(
  context: ChatContext | undefined,
  persona: ChatPersona,
  picked: boolean,
): readonly string[] {
  if (!picked) {
    if (context?.view === 'player' || context?.view === 'similar' || context?.view === 'report')
      return strings.chat.pageStarters.player;
    if (context?.view === 'team') return strings.chat.pageStarters.team;
  }
  return strings.chat.starters[persona];
}

/** The scope of a card with no scope of its own: the page the panel is open on. */
function scopeFromContext(context: ChatContext | undefined): AskScope {
  return context
    ? { view: context.view, ...(context.id ? { id: context.id } : {}) }
    : { view: 'home' };
}

/** What the API takes as `focus`: the card, and where its figures come from. */
export function focusFrom(detail: AskCardDetail, context: ChatContext | undefined): ChatFocus {
  return {
    card_id: detail.card_id,
    title: detail.title,
    scope: detail.scope ?? scopeFromContext(context),
  };
}

function badgeKind(r: ChatResponse): AiBadgeKind {
  if (r.insight_source !== 'ai') return 'computed';
  if (r.kind === 'general') return 'general';
  return r.evidenced ? 'evidenced' : 'ai';
}

function subscribeDock(cb: () => void): () => void {
  if (typeof window.matchMedia !== 'function') return () => undefined;
  const media = window.matchMedia(DOCK_QUERY);
  media.addEventListener('change', cb);
  return () => media.removeEventListener('change', cb);
}
function dockedNow(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(DOCK_QUERY).matches;
}

/**
 * Scout Desk, the analyst panel. It has no floating button: the top bar, the palette or a page's
 * Ask block fire `CHAT_TOGGLE_EVENT`. At 1280px and up it docks beside the content and pushes it
 * aside (no overlay, the page stays usable); narrower it is a bottom sheet. Both are the shared
 * Dialog, so Escape closes and focus returns to where it was.
 *
 * Stateless on the server: the conversation lives here and the last six messages are resent each
 * turn (PLAN section 4). AI text renders with each placeholder as a hoverable evidence value; when
 * the model is off, rejected or over budget the reply is a computed notice with a `Computed`
 * badge, so the panel never shows model text that failed the grounding gates.
 */
export function ChatPanel() {
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState('');
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [stopped, setStopped] = useState(false);
  const [liveSteps, setLiveSteps] = useState<LiveStep[]>([]);
  const [version, setVersion] = useState<string | null>(null);
  const [persistent, setPersistent] = useState(true);
  const abortRef = useRef<AbortController | null>(null);
  const [chosen, setChosen] = useState<ChatPersona | null>(null);
  const [focus, setFocus] = useState<ChatFocus | null>(null);
  const docked = useSyncExternalStore(subscribeDock, dockedNow, () => false);
  const panelId = useId();
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const toggle = () => setOpen((v) => !v);
    window.addEventListener(CHAT_TOGGLE_EVENT, toggle);
    return () => window.removeEventListener(CHAT_TOGGLE_EVENT, toggle);
  }, []);
  // The saved conversation is read after mount, so the server render and first paint agree.
  useEffect(() => {
    setTurns(chatStore.load());
    setPersistent(chatStore.persistent);
    return chatStore.onDegrade(() => setPersistent(false));
  }, []);
  // The data build is needed only to stamp turns and flag older ones, so ask on first open.
  useEffect(() => {
    if (!open || version !== null) return;
    let live = true;
    fetchMeta()
      .then((m) => live && setVersion(m.data_version))
      .catch(() => live && setVersion('unknown'));
    return () => {
      live = false;
    };
  }, [open, version]);
  // Leaving the page ends a running request, so a closed tab never keeps a model loop going.
  useEffect(() => () => abortRef.current?.abort(), []);
  const pathname = usePathname();
  const context = contextFromPath(pathname);
  const contextRef = useRef(context);
  contextRef.current = context;
  // A card asks: open the panel with that card in focus and a first question ready to send.
  useEffect(() => {
    const onAsk = (e: Event) => {
      const detail = (e as CustomEvent<AskCardDetail>).detail;
      if (!detail) return;
      setFocus(focusFrom(detail, contextRef.current));
      setDraft(strings.chat.askAbout.seed);
      setOpen(true);
    };
    window.addEventListener(ASK_CARD_EVENT, onAsk);
    return () => window.removeEventListener(ASK_CARD_EVENT, onAsk);
  }, []);
  // A card belongs to the page it was on; leaving the page drops it.
  useEffect(() => {
    setFocus(null);
  }, [pathname]);
  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: 'end' });
  }, [turns, pending, liveSteps]);

  const persona = chosen ?? defaultPersona(context);

  function commit(next: Turn[]): void {
    setTurns(next);
    chatStore.save(next);
    setPersistent(chatStore.persistent);
  }

  async function ask(question: string): Promise<void> {
    const text = question.trim();
    if (!text || pending) return;
    const stamp = version ?? 'unknown';
    const next: Turn[] = [...turns, { role: 'user', content: text, dataVersion: stamp }];
    commit(next);
    setDraft('');
    setFailure(null);
    setStopped(false);
    setLiveSteps([]);
    setPending(true);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const history: ChatMessage[] = next
        .slice(-MAX_HISTORY)
        .map((t) => ({ role: t.role, content: t.content }));
      const outcome: { response: ChatResponse | null; started: boolean; errored: boolean } = {
        response: null,
        started: false,
        errored: false,
      };
      try {
        await streamChat(
          history,
          context,
          persona,
          focus ?? undefined,
          (event) => {
            if (event.type === 'start') outcome.started = true;
            else if (event.type === 'step') setLiveSteps((prev) => [...prev, event]);
            else if (event.type === 'answer') outcome.response = event.response;
            else outcome.errored = true;
          },
          controller.signal,
        );
      } catch (e) {
        // A stream that failed after it started has already spent model calls: do not run it twice.
        // A limit was reached: the JSON route would only be refused too, or spend another question.
        if (controller.signal.aborted || outcome.started || isLimit(e)) throw e;
      }
      if (outcome.errored) throw new Error('The stream reported an error.');
      // The stream never opened (an older API, a proxy that buffers): ask the JSON route.
      if (!outcome.response && !outcome.started)
        outcome.response = await postChat(history, context, persona, focus ?? undefined);
      if (controller.signal.aborted) throw new DOMException('Stopped', 'AbortError');
      if (!outcome.response) throw new Error('The stream ended without an answer.');
      const response = outcome.response;
      commit([
        ...next,
        {
          role: 'assistant',
          content: response.text,
          dataVersion: stamp,
          response,
          animate: !prefersReducedMotion(),
        },
      ]);
    } catch (e) {
      if (controller.signal.aborted) setStopped(true);
      else setFailure(limitMessage(e) ?? strings.chat.failed);
    } finally {
      abortRef.current = null;
      setLiveSteps([]);
      setPending(false);
    }
  }

  function clearChat(): void {
    abortRef.current?.abort();
    setTurns([]);
    chatStore.clear();
    setStopped(false);
    setFailure(null);
    // The New chat button goes with the conversation; put focus where the next question is typed.
    inputRef.current?.focus();
  }

  function onSubmit(e: FormEvent): void {
    e.preventDefault();
    void ask(draft);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title={strings.chat.title}
      ownTitle
      variant={docked ? 'dock' : 'sheet'}
      initialFocus={inputRef}
      className={
        docked
          ? 'sticky top-14 h-[calc(100dvh-3.5rem)] w-96 shrink-0 self-start border-l border-line print:hidden'
          : 'h-[85dvh] print:hidden'
      }
    >
      <header className="flex items-start justify-between gap-2 border-b border-line p-3">
        <div>
          <DialogTitle className="type-display text-lg">{strings.chat.title}</DialogTitle>
          <p className="text-sm text-chalk-2">{strings.chat.subtitle}</p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {turns.length > 0 && (
            <Button variant="ghost" size="sm" onClick={clearChat}>
              {strings.chat.clear}
            </Button>
          )}
          <DialogClose asChild>
            <IconButton label={strings.chat.close}>
              <X aria-hidden="true" className="size-5" />
            </IconButton>
          </DialogClose>
        </div>
      </header>
      <div
        role="group"
        aria-label={strings.chat.personaLabel}
        className="flex flex-wrap items-center gap-1 border-b border-line px-3 py-2"
      >
        <span className="text-sm text-chalk-2">{strings.chat.personaLabel}</span>
        {PERSONAS.map((p) => (
          <Button
            key={p}
            size="sm"
            variant={p === persona ? 'primary' : 'secondary'}
            aria-pressed={p === persona}
            onClick={() => setChosen(p)}
          >
            {strings.chat.personas[p]}
          </Button>
        ))}
      </div>
      {focus && (
        <div className="flex items-center gap-2 border-b border-line px-3 py-2">
          <span
            data-testid="chat-focus"
            className="min-w-0 truncate rounded-full border border-line-strong px-2 py-0.5 text-sm text-chalk"
          >
            {strings.chat.askAbout.chip(focus.title)}
          </span>
          <IconButton
            label={strings.chat.askAbout.removeChip(focus.title)}
            onClick={() => setFocus(null)}
          >
            <X aria-hidden="true" className="size-4" />
          </IconButton>
        </div>
      )}
      {!persistent && (
        <div
          role="alert"
          data-testid="chat-storage-banner"
          className="mx-3 mt-2 rounded-ctl border border-warn/60 p-2 text-sm text-warn"
        >
          {strings.chat.memoryOnly}
        </div>
      )}
      <div
        className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3 text-base"
        aria-live="polite"
        data-testid="chat-log"
      >
        {turns.length === 0 && (
          <ul className="space-y-1" data-testid="chat-starters">
            {startersFor(context, persona, chosen !== null).map((s) => (
              <li key={s}>
                <Button
                  size="sm"
                  onClick={() => void ask(s)}
                  className="w-full justify-start text-left"
                >
                  {s}
                </Button>
              </li>
            ))}
          </ul>
        )}
        {turns.map((t, i) => (
          <Message
            key={i}
            turn={t}
            earlierBuild={isFromEarlierBuild(t, version)}
            onFollowUp={i === turns.length - 1 && !pending ? (q) => void ask(q) : undefined}
          />
        ))}
        {pending && (
          <div data-testid="chat-live">
            <p className="text-sm text-chalk-2">{strings.chat.sending}</p>
            {liveSteps.length > 0 && (
              <ol
                aria-label={strings.chat.stepsLabel}
                data-testid="chat-live-steps"
                className="mt-1 list-decimal space-y-0.5 pl-5 text-sm text-chalk-2"
              >
                {liveSteps.map((s, i) => (
                  <li key={s.n} className="sl-step-in" style={{ '--i': i } as CSSProperties}>
                    {strings.chat.stepLabels[s.tool] ?? strings.chat.stepFallback}
                    {s.ok ? '' : ` (${strings.chat.stepNoResult})`}
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}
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
          className="resize-none bg-board"
        />
        <div className="mt-2 flex items-center justify-between">
          <span className="text-sm text-chalk-2">{strings.chat.maxLength}</span>
          {pending ? (
            <Button size="sm" onClick={() => abortRef.current?.abort()}>
              {strings.chat.stop}
            </Button>
          ) : (
            <Button type="submit" variant="primary" size="sm" disabled={draft.trim().length === 0}>
              {strings.chat.send}
            </Button>
          )}
        </div>
        <p className="mt-2 text-sm text-chalk-2">{strings.chat.privacy}</p>
      </form>
    </Dialog>
  );
}

function Message({
  turn,
  earlierBuild,
  onFollowUp,
}: {
  turn: Turn;
  earlierBuild: boolean;
  onFollowUp?: ((question: string) => void) | undefined;
}) {
  // Hooks run for every turn; only a fresh answer actually types out.
  const shown = useTypewriter(turn.content, turn.role === 'assistant' && turn.animate === true);
  if (turn.role === 'user') {
    return (
      <div>
        <p className="text-sm font-medium text-chalk-2">{strings.chat.you}</p>
        <p>{turn.content}</p>
      </div>
    );
  }
  const r = turn.response;
  const ai = r?.insight_source === 'ai';
  // The text is typed out over what already passed the grounding gates; the evidence chips, the
  // badge and the rest appear once it is complete.
  const typing = shown < turn.content.length;
  if (typing)
    return (
      <div data-testid="chat-answer" data-typing="true">
        <p className="text-sm font-medium text-chalk-2">{strings.chat.analyst}</p>
        <p>
          <span aria-hidden="true">
            {turn.content.slice(0, shown)}
            <span className="sl-caret" />
          </span>
          <span className="sr-only">{turn.content}</span>
        </p>
      </div>
    );
  return (
    <div data-testid="chat-answer">
      <p className="text-sm font-medium text-chalk-2">{strings.chat.analyst}</p>
      {earlierBuild && (
        <p data-testid="chat-earlier-build" className="text-sm text-warn">
          {strings.chat.earlierBuild}
        </p>
      )}
      <p>
        {ai && r ? <FactText template={r.template} facts={r.facts} /> : turn.content}{' '}
        {r && (
          // Only an answer that was just typed out pops its badge; a restored one is already there.
          <m.span
            className="inline-block"
            data-reveal=""
            initial={turn.animate ? { opacity: 0, scale: 0.6 } : false}
            animate={{ opacity: 1, scale: 1 }}
            transition={spring.magnet}
          >
            <AiBadge
              kind={badgeKind(r)}
              {...(ai
                ? { hint: r.insight_basis }
                : r.reason
                  ? { hint: strings.chat.unavailable(r.reason) }
                  : {})}
            />
          </m.span>
        )}
      </p>
      {r && !r.available && r.reason && (
        <p data-testid="chat-reason" className="mt-1 text-sm text-chalk-2">
          {r.reason}
        </p>
      )}
      {r && r.caveats.length > 0 && (
        <ul aria-label={strings.chat.caveatLabel} className="mt-1 text-sm text-chalk-2">
          {r.caveats.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      )}
      {r && r.cards.length > 0 && (
        <div className="mt-2 space-y-2">
          {r.cards.map((c, i) => (
            <DataCard key={`${c.id}-${i}`} card={c} noAsk />
          ))}
        </div>
      )}
      {r && <ToolTrace tools={r.tools_used} />}
      {r && onFollowUp && (r.follow_ups?.length ?? 0) > 0 && (
        <div className="mt-2" data-testid="chat-follow-ups">
          <p className="text-sm text-chalk-2">{strings.chat.followUpLabel}</p>
          <ul className="mt-1 space-y-1">
            {(r.follow_ups ?? []).map((q) => (
              <li key={q}>
                <Button
                  size="sm"
                  onClick={() => onFollowUp(q)}
                  className="w-full justify-start text-left"
                >
                  {q}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
