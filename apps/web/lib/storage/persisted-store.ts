/** What the browser-kept stores share: read once, save on change, tell the subscribers. */
import { createSafeStorage, type SafeStorage } from './safe-storage';

export abstract class PersistedStore<Snapshot extends { persistent: boolean }> {
  private storage: SafeStorage | null = null;
  private snapshot: Snapshot | null = null;
  private readonly listeners = new Set<() => void>();

  constructor(private readonly makeStorage: () => SafeStorage = () => createSafeStorage()) {}

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): Snapshot => (this.snapshot ??= this.load(this.ensureStorage()));

  protected abstract load(storage: SafeStorage): Snapshot;

  protected save(key: string, value: unknown, next: (persistent: boolean) => Snapshot): void {
    const storage = this.ensureStorage();
    storage.setItem(key, JSON.stringify(value));
    this.snapshot = next(storage.persistent);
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
}
