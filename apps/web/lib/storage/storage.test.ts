import { describe, expect, it, vi } from 'vitest';
import { createSafeStorage } from './safe-storage';
import { parseShortlistImport, serializeShortlist, EMPTY_SHORTLIST } from './shortlist-schema';
import {
  ShortlistStore,
  STORAGE_KEY,
  addEntry,
  addTag,
  moveEntry,
  removeEntry,
  removeTag,
  setDisposition,
  setNotes,
} from './shortlist-store';

const throwing = (): Storage => {
  throw new Error('SecurityError: storage is blocked');
};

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

const player = {
  player_id: 7,
  comp_season: '9001_1',
  name: 'A. Player',
  team_name: 'Alpha FC',
  position_group: 'ST' as const,
  minutes: 900,
};
const key = '7:9001_1';

describe('safeStorage', () => {
  it('falls back to memory when storage cannot be reached, and says it is not persistent', () => {
    const s = createSafeStorage(throwing);
    expect(s.persistent).toBe(false);
    s.setItem('k', 'v');
    expect(s.getItem('k')).toBe('v');
    s.removeItem('k');
    expect(s.getItem('k')).toBeNull();
  });

  it('degrades on a write failure (quota) without losing what was written, and notifies once', () => {
    const real = memoryStorage();
    let fail = false;
    const s = createSafeStorage(() => ({
      ...real,
      getItem: real.getItem.bind(real),
      removeItem: real.removeItem.bind(real),
      setItem: (k: string, v: string) => {
        if (fail) throw new Error('QuotaExceededError');
        real.setItem(k, v);
      },
    }));
    const onDegrade = vi.fn();
    s.onDegrade(onDegrade);
    s.setItem('a', '1');
    expect(s.persistent).toBe(true);
    fail = true;
    s.setItem('b', '2');
    s.setItem('c', '3');
    expect(s.persistent).toBe(false);
    expect(onDegrade).toHaveBeenCalledTimes(1);
    expect(s.getItem('b')).toBe('2');
    expect(s.getItem('a')).toBe('1');
  });
});

describe('shortlist transitions', () => {
  it('adds once, moves, annotates and removes', () => {
    let d = addEntry(EMPTY_SHORTLIST, player, new Date('2026-01-01T00:00:00Z'));
    d = addEntry(d, player);
    expect(d.entries).toHaveLength(1);
    expect(d.entries[0]).toMatchObject({
      column: 'watching',
      added_at: '2026-01-01T00:00:00.000Z',
    });
    d = moveEntry(d, key, 'analysing');
    d = setNotes(d, key, 'Good runs in behind');
    d = addTag(d, key, '  loan target ');
    d = addTag(d, key, 'LOAN TARGET');
    expect(d.entries[0]).toMatchObject({
      column: 'analysing',
      notes: 'Good runs in behind',
      tags: ['loan target'],
    });
    d = removeTag(d, key, 'loan target');
    expect(d.entries[0]?.tags).toEqual([]);
    expect(removeEntry(d, key).entries).toEqual([]);
  });

  it('keeps one disposition per action and clears it with null', () => {
    let d = setDisposition(EMPTY_SHORTLIST, 'fp', 'h1', 'dismissed');
    d = setDisposition(d, 'fp', 'h2', 'done');
    expect(d.dispositions).toHaveLength(1);
    expect(d.dispositions[0]).toMatchObject({ state: 'done', evidence_hash: 'h2' });
    expect(setDisposition(d, 'fp', 'h2', null).dispositions).toEqual([]);
  });
});

describe('ShortlistStore', () => {
  it('persists changes and reloads them', () => {
    const backing = memoryStorage();
    const a = new ShortlistStore(() => createSafeStorage(() => backing));
    a.update((d) => addEntry(d, player));
    expect(JSON.parse(backing.getItem(STORAGE_KEY) ?? '{}').entries).toHaveLength(1);
    const b = new ShortlistStore(() => createSafeStorage(() => backing));
    expect(b.getSnapshot().data.entries).toHaveLength(1);
  });

  it('keeps working in memory with persistent=false when storage throws', () => {
    const store = new ShortlistStore(() => createSafeStorage(throwing));
    store.update((d) => addEntry(d, player));
    const snap = store.getSnapshot();
    expect(snap.persistent).toBe(false);
    expect(snap.data.entries).toHaveLength(1);
  });

  it('starts empty with a warning when stored text is unreadable, and notifies subscribers', () => {
    const backing = memoryStorage();
    backing.setItem(STORAGE_KEY, '{not json');
    const store = new ShortlistStore(() => createSafeStorage(() => backing));
    expect(store.getSnapshot().loadWarning).toMatch(/could not be read/);
    const listener = vi.fn();
    store.subscribe(listener);
    store.update((d) => addEntry(d, player));
    expect(listener).toHaveBeenCalled();
    expect(store.getSnapshot().loadWarning).toBeNull();
  });
});

describe('import', () => {
  it('round-trips an export', () => {
    const data = addEntry(EMPTY_SHORTLIST, player);
    const result = parseShortlistImport(serializeShortlist(data, new Date('2026-02-02T00:00:00Z')));
    expect(result).toEqual({ ok: true, data });
  });

  it('lists every problem with its path instead of stopping at the first', () => {
    const bad = JSON.stringify({
      version: 1,
      dispositions: [],
      entries: [
        {
          player_id: -1,
          comp_season: '',
          name: 'X',
          team_name: null,
          position_group: 'XX',
          minutes: 1,
          column: 'nope',
          notes: '',
          tags: [],
          added_at: 'now',
        },
      ],
    });
    const result = parseShortlistImport(bad);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.length).toBeGreaterThanOrEqual(4);
    expect(result.errors.join('\n')).toContain('entries.0.player_id');
    expect(result.errors.join('\n')).toContain('entries.0.column');
  });

  it('rejects invalid JSON, an unknown version and duplicate players', () => {
    expect(parseShortlistImport('{oops')).toEqual({
      ok: false,
      errors: ['The file is not valid JSON.'],
    });
    const v = parseShortlistImport(JSON.stringify({ version: 2, entries: [], dispositions: [] }));
    expect(v.ok === false && v.errors[0]).toMatch(/Unsupported version 2/);
    const e = { ...addEntry(EMPTY_SHORTLIST, player).entries[0] };
    const dup = parseShortlistImport(
      JSON.stringify({ version: 1, dispositions: [], entries: [e, e] }),
    );
    expect(dup.ok === false && dup.errors[0]).toMatch(/more than once/);
  });
});
