'use client';

/**
 * Scout Desk with its charts is not part of any page's first load: it arrives when first asked for.
 * This stands in the panel's place, hears the events that open it, and passes on what was asked once
 * the panel is listening. The panel then stays mounted, so closing it never aborts a question.
 */
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type ComponentType } from 'react';
import { notifyError } from '@/components/layout/toasts';
import { onDemand, restoreFocus } from '@/components/search/CommandPaletteLoader';
import { ASK_CARD_EVENT, CHAT_TOGGLE_EVENT, askAboutCard, type AskCardDetail } from './chat-events';

const loadPanel = onDemand(() => import('./ChatPanel'));

export function preloadChatPanel(): void {
  loadPanel().catch(() => undefined);
}

/** What was asked before the panel was there to hear it. */
interface Asked {
  open: boolean;
  card: AskCardDetail | null;
  opener: Element | null;
}

const nothing = (): Asked => ({ open: false, card: null, opener: null });

export function ChatPanelLoader() {
  const [Panel, setPanel] = useState<ComponentType | null>(null);
  const asked = useRef<Asked>(nothing());
  const pathname = usePathname();

  // A card belongs to the page it was on; this runs before the hand-over below.
  useEffect(() => {
    asked.current.card = null;
  }, [pathname]);

  useEffect(() => {
    if (Panel) {
      // A child's effects run before its parent's, so the panel is listening by now, and the
      // listeners below were removed in the same commit: nothing is heard twice.
      const { open, card, opener } = asked.current;
      asked.current = nothing();
      // One step later: development mode runs a new component's effects twice, and the panel's
      // second run would drop a card handed over before it.
      queueMicrotask(() => {
        if (open) restoreFocus(opener);
        // A card opens the panel by itself; the toggle makes up any difference.
        if (card) askAboutCard(card);
        if (open !== Boolean(card)) window.dispatchEvent(new Event(CHAT_TOGGLE_EVENT));
      });
      return;
    }
    let loading = false;
    const load = () => {
      if (loading) return;
      loading = true;
      loadPanel()
        .then((m) => m.ChatPanel)
        .then(
          (panel) => setPanel(() => panel),
          () => {
            loading = false;
            asked.current = nothing();
            notifyError();
          },
        );
    };
    const toggle = () => {
      const { open } = asked.current;
      asked.current = { ...asked.current, open: !open, opener: document.activeElement };
      load();
    };
    const ask = (e: Event) => {
      const card = (e as CustomEvent<AskCardDetail>).detail;
      if (!card) return;
      asked.current = { open: true, card, opener: document.activeElement };
      load();
    };
    window.addEventListener(CHAT_TOGGLE_EVENT, toggle);
    window.addEventListener(ASK_CARD_EVENT, ask);
    return () => {
      window.removeEventListener(CHAT_TOGGLE_EVENT, toggle);
      window.removeEventListener(ASK_CARD_EVENT, ask);
    };
  }, [Panel]);

  return Panel ? <Panel /> : null;
}
