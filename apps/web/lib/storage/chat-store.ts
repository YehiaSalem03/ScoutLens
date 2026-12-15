/**
 * The Scout Desk conversation, kept in this tab so a reload does not lose it.
 *
 * Design position: sessionStorage, not localStorage. A conversation is about the page the user was
 * on and the data build they were looking at; it should not follow them into a new tab next week.
 * Each stored answer is trimmed to what the panel needs to show it again (text with its
 * placeholders, facts, caveats, tool trace, source). Cards are dropped: they can be large, and they
 * are rebuilt from the same tools by asking again. Each turn carries the `data_version` it was
 * written against, so an answer from an older build can say so.
 *
 * Anything unreadable starts empty rather than throwing, and the server never sees the history
 * except as the last six messages the client resends.
 */
import { z } from 'zod';
import type { ChatResponse } from '@/lib/api';
import { createSafeStorage, type SafeStorage } from './safe-storage';

export const CHAT_KEY = 'scoutlens.chat.v1';

/** Messages kept (questions and answers each count); past this the oldest are dropped. */
export const MAX_CHAT_TURNS = 20;

const factSchema = z.object({
  id: z.string().max(20),
  kind: z.string().max(40),
  display: z.string().max(300),
  card_ref: z.string().max(200).nullable(),
  field: z.string().max(300),
});

const toolSchema = z.object({
  tool: z.string().max(60),
  handle: z.string().max(20).nullable(),
  ok: z.boolean(),
  note: z.string().max(500),
});

const storedResponseSchema = z.object({
  insight_source: z.enum(['deterministic', 'ai']),
  insight_basis: z.string().max(600),
  text: z.string().max(2_000),
  template: z.string().max(2_000),
  facts: z.array(factSchema).max(60),
  caveats: z.array(z.string().max(300)).max(10),
  available: z.boolean(),
  reason: z.string().max(300).nullable(),
  evidenced: z.boolean(),
  tools_used: z.array(toolSchema).max(30),
  kind: z.enum(['data', 'glossary', 'general']),
});
export type StoredResponse = z.infer<typeof storedResponseSchema>;

const storedTurnSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().max(2_000),
  data_version: z.string().min(1).max(80),
  response: storedResponseSchema.optional(),
});
export type StoredTurn = z.infer<typeof storedTurnSchema>;

export const chatSchema = z.object({
  version: z.literal(1),
  turns: z.array(storedTurnSchema),
});
export type ChatData = z.infer<typeof chatSchema>;

/** A turn as the panel holds it: the full response of an answer that just arrived, or the trimmed one restored. */
export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
  dataVersion: string;
  response?: ChatResponse;
}

/** Keeps only what is needed to show an answer again; cards, rounds and follow-ups are dropped. */
export function trimResponse(r: ChatResponse): StoredResponse {
  return {
    insight_source: r.insight_source,
    insight_basis: r.insight_basis,
    text: r.text,
    template: r.template,
    facts: r.facts,
    caveats: r.caveats,
    available: r.available,
    reason: r.reason,
    evidenced: r.evidenced,
    tools_used: r.tools_used,
    kind: r.kind,
  };
}

/** The stored answer back in the shape the panel renders; the dropped parts come back empty. */
export function restoreResponse(r: StoredResponse): ChatResponse {
  return { ...r, cards: [], rounds: 0, follow_ups: [] };
}

/** The newest `MAX_CHAT_TURNS`, starting at a question: an answer with no question before it is noise. */
export function capTurns<T extends { role: string }>(turns: readonly T[]): T[] {
  const kept = turns.slice(-MAX_CHAT_TURNS);
  while (kept.length > 0 && kept[0]?.role === 'assistant') kept.shift();
  return kept;
}

export function toStored(turns: readonly ChatTurn[]): ChatData {
  return {
    version: 1,
    turns: capTurns(turns).map((t) => ({
      role: t.role,
      content: t.content,
      data_version: t.dataVersion,
      ...(t.response ? { response: trimResponse(t.response) } : {}),
    })),
  };
}

export function fromStored(data: ChatData): ChatTurn[] {
  return capTurns(data.turns).map((t) => ({
    role: t.role,
    content: t.content,
    dataVersion: t.data_version,
    ...(t.response ? { response: restoreResponse(t.response) } : {}),
  }));
}

/** True when an answer was written against a different data build than the one now loaded. */
export function isFromEarlierBuild(turn: ChatTurn, currentVersion: string | null): boolean {
  if (turn.role !== 'assistant' || !currentVersion) return false;
  if (currentVersion === 'unknown' || turn.dataVersion === 'unknown') return false;
  return turn.dataVersion !== currentVersion;
}

export class ChatStore {
  private storage: SafeStorage | null = null;

  constructor(
    private readonly makeStorage: () => SafeStorage = () =>
      createSafeStorage(() => window.sessionStorage),
  ) {}

  /** The saved conversation; empty when nothing is saved or what is saved cannot be read. */
  load(): ChatTurn[] {
    const text = this.ensure().getItem(CHAT_KEY);
    if (text === null) return [];
    try {
      const parsed = chatSchema.safeParse(JSON.parse(text));
      return parsed.success ? fromStored(parsed.data) : [];
    } catch {
      return [];
    }
  }

  save(turns: readonly ChatTurn[]): void {
    const stored = toStored(turns);
    if (stored.turns.length === 0) this.ensure().removeItem(CHAT_KEY);
    else this.ensure().setItem(CHAT_KEY, JSON.stringify(stored));
  }

  clear(): void {
    this.ensure().removeItem(CHAT_KEY);
  }

  /** False when the browser refused storage: the chat lives in memory until the tab closes. */
  get persistent(): boolean {
    return this.ensure().persistent;
  }

  onDegrade(listener: () => void): () => void {
    return this.ensure().onDegrade(listener);
  }

  private ensure(): SafeStorage {
    this.storage ??= this.makeStorage();
    return this.storage;
  }
}

/** The one store the app uses. Created lazily in the browser, so importing it on the server is free. */
export const chatStore = new ChatStore();
