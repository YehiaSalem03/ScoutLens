import { describe, expect, it, vi } from 'vitest';
import { createSafeStorage } from './safe-storage';
import {
  EMPTY_SHORTLIST,
  SHORTLIST_VERSION,
  parseShortlistImport,
  serializeShortlist,
} from './shortlist-schema';
import {
  ShortlistStore,
  STORAGE_KEY,
  addEntry,
  addTag,
  assignShadow,
  moveEntry,
  removeEntry,
  removeFromShadow,
  removeTag,
  reorderShadow,
  setDisposition,
  setNotes,
  setRating,
  setShadowFormation,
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
      version: 2,
      shadow: null,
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
          rating: null,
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
    const v = parseShortlistImport(JSON.stringify({ version: 3, entries: [], dispositions: [] }));
    expect(v.ok === false && v.errors[0]).toMatch(/Unsupported version 3/);
    const e = { ...addEntry(EMPTY_SHORTLIST, player).entries[0] };
    const dup = parseShortlistImport(JSON.stringify({ ...EMPTY_SHORTLIST, entries: [e, e] }));
    expect(dup.ok === false && dup.errors[0]).toMatch(/more than once/);
  });
});

const v1Entry = {
  ...player,
  column: 'analysing',
  notes: 'Watch him',
  tags: ['loan'],
  added_at: '2026-01-01T00:00:00.000Z',
};
const v1File = { version: 1, entries: [v1Entry], dispositions: [] };

describe('storage version 2', () => {
  it('writes version 2', () => {
    expect(SHORTLIST_VERSION).toBe(2);
    expect(JSON.parse(serializeShortlist(EMPTY_SHORTLIST)).version).toBe(2);
  });

  it('migrates an imported v1 file: no rating, no shadow team', () => {
    const result = parseShortlistImport(JSON.stringify(v1File));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.version).toBe(2);
    expect(result.data.shadow).toBeNull();
    expect(result.data.entries[0]).toMatchObject({ ...v1Entry, rating: null });
  });

  it('migrates v1 data found in storage, and keeps v2 data as it is', () => {
    const backing = memoryStorage();
    backing.setItem(STORAGE_KEY, JSON.stringify(v1File));
    const store = new ShortlistStore(() => createSafeStorage(() => backing));
    expect(store.getSnapshot().loadWarning).toBeNull();
    expect(store.getSnapshot().data).toMatchObject({ version: 2, shadow: null });
    expect(store.getSnapshot().data.entries[0]?.rating).toBeNull();
    store.update((d) => setRating(d, key, 4));
    expect(JSON.parse(backing.getItem(STORAGE_KEY) ?? '{}').version).toBe(2);
    const again = new ShortlistStore(() => createSafeStorage(() => backing));
    expect(again.getSnapshot().data.entries[0]?.rating).toBe(4);
  });

  it('round-trips a rating and a shadow team through export and import', () => {
    let d = addEntry(EMPTY_SHORTLIST, player);
    d = setRating(d, key, 5);
    d = setShadowFormation(d, '4-3-3', ['ST1']);
    d = assignShadow(d, 'ST1', key);
    const result = parseShortlistImport(serializeShortlist(d));
    expect(result).toEqual({ ok: true, data: d });
  });

  it('rejects a rating outside 1 to 5 on import', () => {
    const result = parseShortlistImport(
      JSON.stringify({ ...EMPTY_SHORTLIST, entries: [{ ...v1Entry, rating: 6 }] }),
    );
    expect(result.ok).toBe(false);
  });
});

describe('rating and shadow team transitions', () => {
  const second = { ...player, player_id: 8 };
  const keyB = '8:9001_1';
  const start = () => addEntry(addEntry(EMPTY_SHORTLIST, player), second);

  it('sets, clears and refuses ratings', () => {
    let d = setRating(start(), key, 3);
    expect(d.entries[0]?.rating).toBe(3);
    expect(setRating(d, key, 9)).toBe(d);
    expect(setRating(d, key, 2.5)).toBe(d);
    d = setRating(d, key, null);
    expect(d.entries[0]?.rating).toBeNull();
  });

  it('assigns, ranks, reorders and removes', () => {
    let d = setShadowFormation(start(), '4-3-3', ['ST1', 'GK1']);
    d = assignShadow(d, 'ST1', key);
    d = assignShadow(d, 'ST1', keyB);
    expect(d.shadow?.slots['ST1']).toEqual([key, keyB]);
    d = reorderShadow(d, 'ST1', keyB, -1);
    expect(d.shadow?.slots['ST1']).toEqual([keyB, key]);
    expect(reorderShadow(d, 'ST1', keyB, -1)).toBe(d);
    d = removeFromShadow(d, keyB);
    expect(d.shadow?.slots['ST1']).toEqual([key]);
  });

  it('keeps a player in one slot only, caps a slot at three, ignores strangers', () => {
    let d = setShadowFormation(start(), '4-3-3', ['ST1', 'GK1']);
    d = assignShadow(d, 'ST1', key);
    d = assignShadow(d, 'GK1', key);
    expect(d.shadow?.slots).toEqual({ GK1: [key] });
    expect(assignShadow(d, 'GK1', '99:nope')).toBe(d);
    let full = d;
    for (const id of [9, 10, 11]) {
      full = addEntry(full, { ...player, player_id: id });
      full = assignShadow(full, 'ST1', `${id}:9001_1`);
    }
    expect(full.shadow?.slots['ST1']).toHaveLength(3);
    const over = addEntry(full, { ...player, player_id: 12 });
    expect(assignShadow(over, 'ST1', '12:9001_1')).toBe(over);
  });

  it('switching formation keeps the slots that still exist; removing a player clears theirs', () => {
    let d = setShadowFormation(start(), '4-3-3', ['ST1', 'GK1']);
    d = assignShadow(d, 'ST1', key);
    d = assignShadow(d, 'GK1', keyB);
    d = setShadowFormation(d, '4-2-3-1', ['GK1', 'ST1', 'AM_W2']);
    expect(d.shadow).toEqual({ formation: '4-2-3-1', slots: { ST1: [key], GK1: [keyB] } });
    d = setShadowFormation(d, '3-5-2', ['GK1']);
    expect(d.shadow?.slots).toEqual({ GK1: [keyB] });
    expect(removeEntry(d, keyB).shadow?.slots).toEqual({});
  });
});
