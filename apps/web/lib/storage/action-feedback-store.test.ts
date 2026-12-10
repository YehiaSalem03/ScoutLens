import { describe, expect, it, vi } from 'vitest';
import {
  ActionFeedbackStore,
  EMPTY_FEEDBACK,
  FEEDBACK_KEY,
  MAX_VOTES,
  setVote,
  voteOf,
} from './action-feedback-store';
import { createSafeStorage } from './safe-storage';

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    key: () => null,
    get length() {
      return m.size;
    },
  };
}

const FP = 'weak_position:12:9001_1:CB';

describe('feedback transitions', () => {
  it('sets, replaces and clears a vote, and ignores a repeat', () => {
    const up = setVote(EMPTY_FEEDBACK, FP, 'up');
    expect(voteOf(up, FP)).toBe('up');
    expect(setVote(up, FP, 'up')).toBe(up);
    const down = setVote(up, FP, 'down');
    expect(voteOf(down, FP)).toBe('down');
    expect(voteOf(setVote(down, FP, null), FP)).toBeNull();
    expect(setVote(EMPTY_FEEDBACK, FP, null)).toBe(EMPTY_FEEDBACK);
  });

  it('keeps the newest votes past the cap', () => {
    let data = EMPTY_FEEDBACK;
    for (let i = 0; i < MAX_VOTES + 3; i += 1)
      data = setVote(data, `rule:${i}`, 'down', new Date(2026, 0, 1, 0, 0, i));
    expect(Object.keys(data.votes)).toHaveLength(MAX_VOTES);
    expect(voteOf(data, 'rule:0')).toBeNull();
    expect(voteOf(data, `rule:${MAX_VOTES + 2}`)).toBe('down');
  });
});

describe('ActionFeedbackStore', () => {
  it('persists a vote and reloads it in a new store over the same storage (a page reload)', () => {
    const backing = memoryStorage();
    const first = new ActionFeedbackStore(() => createSafeStorage(() => backing));
    first.update((d) => setVote(d, FP, 'down'));
    expect(JSON.parse(backing.getItem(FEEDBACK_KEY) as string)).toMatchObject({
      version: 1,
      votes: { [FP]: { vote: 'down' } },
    });

    const second = new ActionFeedbackStore(() => createSafeStorage(() => backing));
    expect(voteOf(second.getSnapshot().data, FP)).toBe('down');
  });

  it('notifies subscribers once per real change', () => {
    const store = new ActionFeedbackStore(() => createSafeStorage(() => memoryStorage()));
    const listener = vi.fn();
    store.subscribe(listener);
    store.update((d) => setVote(d, FP, 'up'));
    store.update((d) => setVote(d, FP, 'up'));
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('starts empty on unreadable text and replaces it on the first vote', () => {
    const backing = memoryStorage();
    backing.setItem(FEEDBACK_KEY, '{not json');
    const store = new ActionFeedbackStore(() => createSafeStorage(() => backing));
    expect(store.getSnapshot().data).toEqual(EMPTY_FEEDBACK);
    store.update((d) => setVote(d, FP, 'up'));
    expect(
      voteOf(
        new ActionFeedbackStore(() => createSafeStorage(() => backing)).getSnapshot().data,
        FP,
      ),
    ).toBe('up');
  });

  it('keeps working in memory, not persistent, when storage throws', () => {
    const store = new ActionFeedbackStore(() =>
      createSafeStorage(() => {
        throw new Error('blocked');
      }),
    );
    store.update((d) => setVote(d, FP, 'up'));
    expect(store.getSnapshot().persistent).toBe(false);
    expect(voteOf(store.getSnapshot().data, FP)).toBe('up');
  });
});
