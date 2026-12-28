'use client';

/** When the panel is open and which card it is asked about. */
import { useEffect, useRef, useState } from 'react';
import type { ChatFocus } from '@/lib/api';
import { strings } from '@/lib/strings';
import { matchesMedia } from '@/lib/use-media-query';
import { contextNow, focusFrom } from './chat-context';
import { ASK_CARD_EVENT, CHAT_TOGGLE_EVENT, type AskCardDetail } from './chat-events';

/** From this width the panel docks beside the content; narrower, it is a sheet over it. */
export const DOCK_QUERY = '(min-width: 80rem)';

export function useChatPanel(pathname: string | null) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [focus, setFocus] = useState<ChatFocus | null>(null);

  useEffect(() => {
    const toggle = () => setOpen((v) => !v);
    window.addEventListener(CHAT_TOGGLE_EVENT, toggle);
    return () => window.removeEventListener(CHAT_TOGGLE_EVENT, toggle);
  }, []);
  const pathRef = useRef(pathname);
  pathRef.current = pathname;
  // A card asks: open the panel with that card in focus and a first question ready to send.
  useEffect(() => {
    const onAsk = (e: Event) => {
      const detail = (e as CustomEvent<AskCardDetail>).detail;
      if (!detail) return;
      setFocus(focusFrom(detail, contextNow(pathRef.current)));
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
  // A name in an answer links away. The sheet covers the page it leads to, so it closes; the
  // docked panel sits beside it and stays.
  const openedOn = useRef(pathname);
  useEffect(() => {
    if (openedOn.current === pathname) return;
    openedOn.current = pathname;
    if (!matchesMedia(DOCK_QUERY)) setOpen(false);
  }, [pathname]);

  return { open, setOpen, draft, setDraft, focus, setFocus };
}
