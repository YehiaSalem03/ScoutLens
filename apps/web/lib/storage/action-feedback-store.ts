/**
 * Thumbs up and down on recommended actions, kept in this browser only.
 *
 * Design position: the database is read-only, so feedback can only live in localStorage, like the
 * done and dismissed marks on the shortlist. It has its own key and its own small store so a
 * bad vote record can never take the shortlist down with it. A vote is keyed by the action's
 * fingerprint (the rule and its subject), not its evidence hash: "this kind of recommendation
 * is not useful for this team" should survive the figures moving. A thumbs-down hides the action
 * under "Hidden by you", where it can be shown again.
 *
 * Every change is a pure `FeedbackData -> FeedbackData` function; the store only loads, applies,
 * saves and notifies, and starts empty rather than throwing when what is stored is unreadable.
 */
import { useSyncExternalStore } from 'react';
import * as z from 'zod/mini';
import { createSafeStorage, type SafeStorage } from './safe-storage';
import './zod-locale';

export const FEEDBACK_KEY = 'scoutlens.actionFeedback.v1';

/** Votes kept; past this the oldest are dropped so the key cannot grow without bound. */
export const MAX_VOTES = 500;

export type Vote = 'up' | 'down';

const voteSchema = z.object({
  vote: z.enum(['up', 'down']),
  at: z.string().check(z.maxLength(40)),
});

export const feedbackSchema = z.object({
  version: z.literal(1),
  votes: z.record(z.string().check(z.minLength(1), z.maxLength(200)), voteSchema),
});
export type FeedbackData = z.infer<typeof feedbackSchema>;

export const EMPTY_FEEDBACK: FeedbackData = { version: 1, votes: {} };

/** Sets a vote, or clears it with `null`. Voting the same way twice is a no-op. */
export function setVote(
  data: FeedbackData,
  fingerprint: string,
  vote: Vote | null,
  now: Date = new Date(),
): FeedbackData {
  const current = data.votes[fingerprint]?.vote ?? null;
  if (current === vote) return data;
  const rest = Object.fromEntries(
    Object.entries(data.votes).filter(([key]) => key !== fingerprint),
  );
  if (vote === null) return { ...data, votes: rest };
  const entries = Object.entries({ ...rest, [fingerprint]: { vote, at: now.toISOString() } });
  // Oldest first, so the cap drops the stalest votes.
  entries.sort((a, b) => a[1].at.localeCompare(b[1].at));
  return { ...data, votes: Object.fromEntries(entries.slice(-MAX_VOTES)) };
}

export const voteOf = (data: FeedbackData, fingerprint: string): Vote | null =>
  data.votes[fingerprint]?.vote ?? null;

export interface FeedbackSnapshot {
  data: FeedbackData;
  /** False when storage is unavailable: votes live in memory until the tab closes. */
  persistent: boolean;
}

const SERVER_SNAPSHOT: FeedbackSnapshot = { data: EMPTY_FEEDBACK, persistent: true };

export class ActionFeedbackStore {
  private storage: SafeStorage | null = null;
  private snapshot: FeedbackSnapshot | null = null;
  private readonly listeners = new Set<() => void>();

  constructor(private readonly makeStorage: () => SafeStorage = () => createSafeStorage()) {}

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getServerSnapshot = (): FeedbackSnapshot => SERVER_SNAPSHOT;

  getSnapshot = (): FeedbackSnapshot => (this.snapshot ??= this.load());

  update(change: (data: FeedbackData) => FeedbackData): void {
    const current = this.getSnapshot();
    const next = change(current.data);
    if (next === current.data) return;
    const storage = this.ensureStorage();
    storage.setItem(FEEDBACK_KEY, JSON.stringify(next));
    this.snapshot = { data: next, persistent: storage.persistent };
    this.listeners.forEach((l) => l());
  }

  private ensureStorage(): SafeStorage {
    if (!this.storage) {
      this.storage = this.makeStorage();
      this.storage.onDegrade(() => {
        if (this.snapshot) this.snapshot = { ...this.snapshot, persistent: false };
        this.listeners.forEach((l) => l());
      });
    }
    return this.storage;
  }

  private load(): FeedbackSnapshot {
    const storage = this.ensureStorage();
    let data = EMPTY_FEEDBACK;
    const text = storage.getItem(FEEDBACK_KEY);
    if (text !== null) {
      try {
        const parsed = feedbackSchema.safeParse(JSON.parse(text));
        if (parsed.success) data = parsed.data;
      } catch {
        // Unreadable: start empty. The first vote replaces the stored text.
      }
    }
    return { data, persistent: storage.persistent };
  }
}

/** The one store the app uses. Created lazily in the browser, so importing it on the server is free. */
export const actionFeedbackStore = new ActionFeedbackStore();

/** Subscribes a component to the votes. The server snapshot is empty, so hydration never mismatches. */
export function useActionFeedback(): FeedbackSnapshot {
  return useSyncExternalStore(
    actionFeedbackStore.subscribe,
    actionFeedbackStore.getSnapshot,
    actionFeedbackStore.getServerSnapshot,
  );
}
