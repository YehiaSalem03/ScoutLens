/**
 * The shortlist store: pure transitions plus a tiny external store for React.
 *
 * Design position: every change is a pure `ShortlistData -> ShortlistData` function (tested
 * without a DOM), and the store only loads, applies, saves and notifies. State is read from
 * storage once; if what is stored is unreadable the store starts empty and says so rather than
 * throwing, and the unreadable text is left alone until the user's first change replaces it.
 */
import { createSafeStorage, type SafeStorage } from './safe-storage';
import {
  EMPTY_SHORTLIST,
  MAX_ENTRIES,
  MAX_NOTES_CHARS,
  MAX_TAGS,
  MAX_TAG_CHARS,
  entryKey,
  shortlistSchema,
  type Disposition,
  type ShortlistColumn,
  type ShortlistData,
  type ShortlistEntry,
} from './shortlist-schema';

export const STORAGE_KEY = 'scoutlens.shortlist.v1';

export type NewEntry = Pick<
  ShortlistEntry,
  'player_id' | 'comp_season' | 'name' | 'team_name' | 'position_group' | 'minutes'
>;

export function addEntry(
  data: ShortlistData,
  entry: NewEntry,
  now: Date = new Date(),
): ShortlistData {
  if (
    data.entries.some((e) => entryKey(e) === entryKey(entry)) ||
    data.entries.length >= MAX_ENTRIES
  )
    return data;
  const added: ShortlistEntry = {
    ...entry,
    column: 'watching',
    notes: '',
    tags: [],
    added_at: now.toISOString(),
  };
  return { ...data, entries: [...data.entries, added] };
}

const patch = (
  data: ShortlistData,
  key: string,
  change: Partial<ShortlistEntry>,
): ShortlistData => ({
  ...data,
  entries: data.entries.map((e) => (entryKey(e) === key ? { ...e, ...change } : e)),
});

export const moveEntry = (
  data: ShortlistData,
  key: string,
  column: ShortlistColumn,
): ShortlistData => patch(data, key, { column });

export const setNotes = (data: ShortlistData, key: string, notes: string): ShortlistData =>
  patch(data, key, { notes: notes.slice(0, MAX_NOTES_CHARS) });

/** Tags are trimmed, case-folded for the duplicate check, and capped; an empty tag is dropped. */
export function addTag(data: ShortlistData, key: string, tag: string): ShortlistData {
  const clean = tag.trim().slice(0, MAX_TAG_CHARS);
  const entry = data.entries.find((e) => entryKey(e) === key);
  if (!entry || !clean || entry.tags.length >= MAX_TAGS) return data;
  if (entry.tags.some((t) => t.toLowerCase() === clean.toLowerCase())) return data;
  return patch(data, key, { tags: [...entry.tags, clean] });
}

export function removeTag(data: ShortlistData, key: string, tag: string): ShortlistData {
  const entry = data.entries.find((e) => entryKey(e) === key);
  return entry ? patch(data, key, { tags: entry.tags.filter((t) => t !== tag) }) : data;
}

export const removeEntry = (data: ShortlistData, key: string): ShortlistData => ({
  ...data,
  entries: data.entries.filter((e) => entryKey(e) !== key),
});

export function setDisposition(
  data: ShortlistData,
  fingerprint: string,
  evidenceHash: string,
  state: Disposition['state'] | null,
  now: Date = new Date(),
): ShortlistData {
  const rest = data.dispositions.filter((d) => d.fingerprint !== fingerprint);
  return {
    ...data,
    dispositions:
      state === null
        ? rest
        : [...rest, { fingerprint, evidence_hash: evidenceHash, state, at: now.toISOString() }],
  };
}

export interface ShortlistSnapshot {
  data: ShortlistData;
  /** False when storage is unavailable: changes live in memory until the tab closes. */
  persistent: boolean;
  /** Set when stored data could not be read; the first change replaces it. */
  loadWarning: string | null;
}

const SERVER_SNAPSHOT: ShortlistSnapshot = {
  data: EMPTY_SHORTLIST,
  persistent: true,
  loadWarning: null,
};

export class ShortlistStore {
  private storage: SafeStorage | null = null;
  private snapshot: ShortlistSnapshot | null = null;
  private readonly listeners = new Set<() => void>();

  constructor(private readonly makeStorage: () => SafeStorage = () => createSafeStorage()) {}

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getServerSnapshot = (): ShortlistSnapshot => SERVER_SNAPSHOT;

  getSnapshot = (): ShortlistSnapshot => (this.snapshot ??= this.load());

  update(change: (data: ShortlistData) => ShortlistData): void {
    const current = this.getSnapshot();
    const next = change(current.data);
    if (next === current.data) return;
    this.commit(next);
  }

  /** Replaces everything, used by import after validation. */
  replace(data: ShortlistData): void {
    this.commit(data);
  }

  private commit(data: ShortlistData): void {
    const storage = this.ensureStorage();
    storage.setItem(STORAGE_KEY, JSON.stringify(data));
    this.snapshot = { data, persistent: storage.persistent, loadWarning: null };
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

  private load(): ShortlistSnapshot {
    const storage = this.ensureStorage();
    let data = EMPTY_SHORTLIST;
    let loadWarning: string | null = null;
    const text = storage.getItem(STORAGE_KEY);
    if (text !== null) {
      try {
        const parsed = shortlistSchema.safeParse(JSON.parse(text));
        if (parsed.success) data = parsed.data;
        else
          loadWarning =
            'The saved shortlist could not be read. Starting empty; your next change replaces it.';
      } catch {
        loadWarning =
          'The saved shortlist could not be read. Starting empty; your next change replaces it.';
      }
    }
    return { data, persistent: storage.persistent, loadWarning };
  }
}

/** The one store the app uses. Created lazily in the browser, so importing it on the server is free. */
export const shortlistStore = new ShortlistStore();
