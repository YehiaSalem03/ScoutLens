'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Dialog } from '@/components/ui/Dialog';
import type { ChatPersona } from '@/lib/api';
import { strings } from '@/lib/strings';
import { useMediaQuery } from '@/lib/use-media-query';
import { contextFromPath, contextNow, defaultPersona, startersFor } from './chat-context';
import { ChatComposer } from './ChatComposer';
import { ChatHeader, FocusChip, PersonaPicker } from './ChatControls';
import { ChatLog } from './ChatLog';
import { DOCK_QUERY, useChatPanel } from './useChatPanel';
import { useChatSession } from './useChatSession';

/**
 * Scout Desk, the analyst panel. It has no floating button: the top bar, the palette or a page's
 * Ask block fire `CHAT_TOGGLE_EVENT`. At 1280px and up it docks beside the content and pushes it
 * aside (no overlay, the page stays usable); narrower it is a bottom sheet. Both are the shared
 * Dialog, so Escape closes and focus returns to where it was.
 *
 * Stateless on the server: the conversation lives here (`useChatSession`). Answers are drawn by
 * `ChatAnswer`; when the model is off, rejected or over budget the reply is a computed notice with
 * a `Computed` badge, so the panel never shows model text that failed the grounding gates.
 */
export function ChatPanel() {
  const pathname = usePathname();
  const context = contextFromPath(pathname);
  const { open, setOpen, draft, setDraft, focus, setFocus } = useChatPanel(pathname);
  const chat = useChatSession(open, setDraft);
  const [chosen, setChosen] = useState<ChatPersona | null>(null);
  const docked = useMediaQuery(DOCK_QUERY);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const { turns, pending, liveSteps, writing, slow, failure, stopped } = chat;

  // While waiting, the log follows the newest line. An answer is read from its verdict, so once it
  // arrives the log stops at the question above it rather than at the last button.
  useEffect(() => {
    const log = logRef.current;
    if (!log) return;
    const answered = !pending && turns.at(-1)?.role === 'assistant';
    const question = answered
      ? [...log.querySelectorAll<HTMLElement>('[data-question]')].at(-1)
      : undefined;
    log.scrollTop = question ? question.offsetTop - 12 : log.scrollHeight;
  }, [turns, pending, liveSteps, writing, slow, failure, stopped, open]);

  const persona = chosen ?? defaultPersona(context);

  function ask(question: string): void {
    void chat.ask(question, { page: () => contextNow(pathname), persona, focus });
  }

  function clearChat(): void {
    chat.clear();
    // The New chat button goes with the conversation; put focus where the next question is typed.
    inputRef.current?.focus();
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
      <ChatHeader started={turns.length > 0} onClear={clearChat} />
      <PersonaPicker persona={persona} onPick={setChosen} />
      {focus && <FocusChip focus={focus} onRemove={() => setFocus(null)} />}
      {!chat.persistent && (
        <div
          role="alert"
          data-testid="chat-storage-banner"
          className="mx-3 mt-2 rounded-ctl border border-warn/60 p-2 text-sm text-warn"
        >
          {strings.chat.memoryOnly}
        </div>
      )}
      <ChatLog
        ref={logRef}
        turns={turns}
        starters={startersFor(context, persona, chosen !== null)}
        version={chat.version}
        pending={pending}
        writing={writing}
        slow={slow}
        liveSteps={liveSteps}
        stopped={stopped}
        failure={failure}
        onAsk={ask}
      />
      <ChatComposer
        ref={inputRef}
        draft={draft}
        pending={pending}
        onDraft={setDraft}
        onAsk={ask}
        onStop={chat.stop}
      />
    </Dialog>
  );
}
