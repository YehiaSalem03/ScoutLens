import { describe, expect, it } from 'vitest';
import type { ChatResponse } from '@/lib/api';
import { createSafeStorage } from './safe-storage';
import {
  CHAT_KEY,
  ChatStore,
  MAX_CHAT_TURNS,
  capTurns,
  isFromEarlierBuild,
  toStored,
  type ChatTurn,
} from './chat-store';

function memoryStorage(initial: Record<string, string> = {}): Storage {
  const map = new Map(Object.entries(initial));
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (k) => map.get(k) ?? null,
    key: (i) => [...map.keys()][i] ?? null,
    removeItem: (k) => void map.delete(k),
    setItem: (k, v) => void map.set(k, v),
  };
}

const response = (): ChatResponse => ({
  insight_source: 'ai',
  insight_basis: 'basis',
  text: 'Alex played 1200 minutes.',
  template: '{f1} played {f2} minutes.',
  facts: [{ id: 'f1', kind: 'player', display: 'Alex', card_ref: null, field: 'q1 / name' }],
  caveats: ['A caveat.'],
  available: true,
  reason: null,
  evidenced: true,
  tools_used: [{ tool: 'search_players', handle: 'q1', ok: true, note: 'Searched' }],
  cards: [
    {
      id: 'c',
      title: 'Big card',
      type: 'table',
      subtitle: null,
      data: {},
    } as unknown as ChatResponse['cards'][number],
  ],
  rounds: 3,
  kind: 'data',
  follow_ups: ['Next?'],
});

const user = (n: number, v = 'dv1'): ChatTurn => ({
  role: 'user',
  content: `q${n}`,
  dataVersion: v,
});
const answer = (n: number, v = 'dv1'): ChatTurn => ({
  role: 'assistant',
  content: `a${n}`,
  dataVersion: v,
  response: response(),
});

const storeOver = (storage: Storage) => new ChatStore(() => createSafeStorage(() => storage));

describe('chat store', () => {
  it('saves under the versioned key and trims answers to template, facts, caveats, trace and source', () => {
    const storage = memoryStorage();
    storeOver(storage).save([user(1), answer(1)]);
    const saved = JSON.parse(storage.getItem(CHAT_KEY) ?? '{}') as {
      version: number;
      turns: Array<{ data_version: string; response?: Record<string, unknown> }>;
    };
    expect(saved.version).toBe(1);
    expect(saved.turns[1]?.data_version).toBe('dv1');
    const kept = Object.keys(saved.turns[1]?.response ?? {});
    expect(kept).toEqual(
      expect.arrayContaining(['template', 'facts', 'caveats', 'tools_used', 'insight_source']),
    );
    expect(kept).not.toContain('cards');
    expect(kept).not.toContain('follow_ups');
    expect(kept).not.toContain('rounds');
  });

  it('round-trips a conversation, with the dropped parts back as empty', () => {
    const store = storeOver(memoryStorage());
    store.save([user(1), answer(1)]);
    const loaded = store.load();
    expect(loaded.map((t) => t.content)).toEqual(['q1', 'a1']);
    expect(loaded[1]?.response).toMatchObject({
      template: '{f1} played {f2} minutes.',
      cards: [],
      follow_ups: [],
    });
    expect(loaded[1]?.dataVersion).toBe('dv1');
  });

  it('keeps the lines of an answer and the ids its names link to', () => {
    const store = storeOver(memoryStorage());
    const turn = answer(1);
    store.save([
      user(1),
      {
        ...turn,
        response: {
          ...response(),
          facts: [{ ...response().facts[0]!, entity_id: '7' }],
          blocks: [
            { type: 'verdict', template: '{f1} is the pick.' },
            { type: 'caution', template: 'Watch: {f1} is light on minutes.' },
          ],
        },
      },
    ]);
    const restored = store.load()[1]?.response;
    expect(restored?.blocks?.map((b) => b.type)).toEqual(['verdict', 'caution']);
    expect(restored?.facts[0]?.entity_id).toBe('7');
  });

  it('keeps at most 20 turns, the newest, starting at a question', () => {
    const many: ChatTurn[] = [];
    for (let i = 1; i <= 15; i += 1) many.push(user(i), answer(i));
    const kept = capTurns(many);
    expect(kept.length).toBeLessThanOrEqual(MAX_CHAT_TURNS);
    expect(kept[0]?.role).toBe('user');
    expect(kept.at(-1)?.content).toBe('a15');
    const store = storeOver(memoryStorage());
    store.save(many);
    expect(store.load().length).toBe(kept.length);
  });

  it('starts empty on a corrupt value, a wrong shape or a wrong version', () => {
    for (const bad of [
      'not json',
      '{"version":2,"turns":[]}',
      '{"version":1,"turns":[{"role":"x"}]}',
    ])
      expect(storeOver(memoryStorage({ [CHAT_KEY]: bad })).load()).toEqual([]);
  });

  it('clear removes the saved conversation, and saving nothing removes the key', () => {
    const storage = memoryStorage();
    const store = storeOver(storage);
    store.save([user(1)]);
    store.clear();
    expect(storage.getItem(CHAT_KEY)).toBeNull();
    store.save([user(1)]);
    store.save([]);
    expect(storage.getItem(CHAT_KEY)).toBeNull();
  });

  it('runs in memory and reports it when storage is unavailable', () => {
    const store = new ChatStore(() =>
      createSafeStorage(() => {
        throw new Error('blocked');
      }),
    );
    store.save([user(1), answer(1)]);
    expect(store.persistent).toBe(false);
    expect(store.load().map((t) => t.content)).toEqual(['q1', 'a1']);
  });

  it('flags only answers from a different, known data build', () => {
    expect(isFromEarlierBuild(answer(1, 'dv1'), 'dv2')).toBe(true);
    expect(isFromEarlierBuild(answer(1, 'dv1'), 'dv1')).toBe(false);
    expect(isFromEarlierBuild(answer(1, 'dv1'), null)).toBe(false);
    expect(isFromEarlierBuild(answer(1, 'unknown'), 'dv2')).toBe(false);
    expect(isFromEarlierBuild(user(1, 'dv1'), 'dv2')).toBe(false);
  });

  it('stamps every stored turn with its data version', () => {
    expect(toStored([user(1, 'dv9')]).turns[0]?.data_version).toBe('dv9');
  });
});
