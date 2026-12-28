'use client';

/**
 * The conversation behind the panel: the saved turns and the one question in flight. The server
 * keeps nothing, so the last six messages are resent each turn.
 */
import { useEffect, useRef, useState } from 'react';
import {
  fetchMeta,
  type ChatContext,
  type ChatFocus,
  type ChatMessage,
  type ChatPersona,
  type ChatStreamEvent,
} from '@/lib/api';
import { chatStore, type ChatTurn } from '@/lib/storage/chat-store';
import { strings } from '@/lib/strings';
import { limitMessage } from './api-message';
import { requestAnswer } from './chat-request';

/** Mirrors the API: a conversation is at most 6 messages. */
const MAX_HISTORY = 6;
/** A quiet strong model answers in 4 to 12 s, so past this the wait needs a word. */
const SLOW_AFTER_MS = 8_000;

/** `animate` marks an answer that just arrived, so it is typed out once and never again on a reload. */
export type Turn = ChatTurn & { animate?: boolean };
export type LiveStep = Extract<ChatStreamEvent, { type: 'step' }>;

/** The typewriter is decoration: skipped under reduced motion, and where motion cannot be asked about. */
function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia !== 'function' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export function useChatSession(open: boolean, setDraft: (draft: string) => void) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [stopped, setStopped] = useState(false);
  const [liveSteps, setLiveSteps] = useState<LiveStep[]>([]);
  const [writing, setWriting] = useState(false);
  const [slow, setSlow] = useState(false);
  const [version, setVersion] = useState<string | null>(null);
  const [persistent, setPersistent] = useState(true);
  const abortRef = useRef<AbortController | null>(null);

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
  // A step that takes a while gets a word of explanation, until something new happens.
  useEffect(() => {
    setSlow(false);
    if (!pending) return;
    const timer = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => clearTimeout(timer);
  }, [pending, writing, liveSteps]);

  function commit(next: Turn[]): void {
    setTurns(next);
    chatStore.save(next);
    setPersistent(chatStore.persistent);
  }

  function onProgress(event: ChatStreamEvent): void {
    if (event.type === 'step') {
      // The writer may send for one more round of lookups.
      setWriting(false);
      setLiveSteps((prev) => [...prev, event]);
    } else setWriting(true);
  }

  async function ask(
    question: string,
    {
      page,
      persona,
      focus,
    }: {
      page: () => ChatContext | undefined;
      persona: ChatPersona;
      focus: ChatFocus | null;
    },
  ): Promise<void> {
    const text = question.trim();
    if (!text || pending) return;
    const stamp = version ?? 'unknown';
    const next: Turn[] = [...turns, { role: 'user', content: text, dataVersion: stamp }];
    commit(next);
    setDraft('');
    setFailure(null);
    setStopped(false);
    setLiveSteps([]);
    setWriting(false);
    setPending(true);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const history: ChatMessage[] = next
        .slice(-MAX_HISTORY)
        .map((t) => ({ role: t.role, content: t.content }));
      const response = await requestAnswer(
        history,
        page(),
        persona,
        focus ?? undefined,
        onProgress,
        controller.signal,
      );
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
      setWriting(false);
      setPending(false);
    }
  }

  const stop = () => abortRef.current?.abort();

  function clear(): void {
    abortRef.current?.abort();
    setTurns([]);
    chatStore.clear();
    setStopped(false);
    setFailure(null);
  }

  return {
    turns,
    pending,
    failure,
    stopped,
    liveSteps,
    writing,
    slow,
    version,
    persistent,
    ask,
    stop,
    clear,
  };
}
