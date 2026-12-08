/**
 * Storage that never throws.
 *
 * Design position: `localStorage` is absent or throws in private windows, with cookies blocked,
 * when the quota is full and during server rendering. A shortlist that crashes the page in those
 * cases would lose the user's work, so every read and write goes through here: on the first
 * failure the store switches to memory for the rest of the session and says so (`persistent`),
 * and the UI shows a banner instead of pretending the data is saved. A memory mirror of every
 * written value is kept even while storage works, so the switch loses nothing already entered.
 */
export interface SafeStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  /** False once any storage call has failed: data now lives in memory only. */
  readonly persistent: boolean;
  /** Called when `persistent` flips to false. Returns an unsubscribe function. */
  onDegrade(listener: () => void): () => void;
}

export function createSafeStorage(resolve: () => Storage = () => window.localStorage): SafeStorage {
  const memory = new Map<string, string>();
  const listeners = new Set<() => void>();
  let storage: Storage | null = null;
  let persistent = true;

  const degrade = () => {
    if (!persistent) return;
    persistent = false;
    storage = null;
    listeners.forEach((l) => l());
  };

  const open = (): Storage | null => {
    if (!persistent) return null;
    if (storage) return storage;
    try {
      const s = resolve();
      // Some browsers hand out a Storage object whose first write throws; probe so the failure
      // shows on load rather than on the user's first edit.
      s.setItem('__scoutlens_probe__', '1');
      s.removeItem('__scoutlens_probe__');
      storage = s;
      return s;
    } catch {
      degrade();
      return null;
    }
  };

  return {
    getItem(key) {
      const s = open();
      if (s) {
        try {
          return s.getItem(key) ?? memory.get(key) ?? null;
        } catch {
          degrade();
        }
      }
      return memory.get(key) ?? null;
    },
    setItem(key, value) {
      memory.set(key, value);
      const s = open();
      if (!s) return;
      try {
        s.setItem(key, value);
      } catch {
        degrade();
      }
    },
    removeItem(key) {
      memory.delete(key);
      const s = open();
      if (!s) return;
      try {
        s.removeItem(key);
      } catch {
        degrade();
      }
    },
    get persistent() {
      // Opening is lazy; report the real state to the first reader.
      open();
      return persistent;
    },
    onDegrade(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
