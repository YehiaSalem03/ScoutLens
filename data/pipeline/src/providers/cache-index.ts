/** The stamp of each cached match, so a re-run only fetches what changed. */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { writeAtomic } from '../files.ts';

export class CacheIndex {
  private readonly path: string;
  private entries: Record<string, string | null> | null = null;

  constructor(rawDir: string) {
    this.path = join(rawDir, 'cache-index.json');
  }

  /** Read once; a missing or unreadable index starts empty, which only means fetching again. */
  async load(): Promise<Record<string, string | null>> {
    if (this.entries) return this.entries;
    try {
      this.entries = JSON.parse(await readFile(this.path, 'utf8')) as Record<string, string | null>;
    } catch {
      this.entries = {};
    }
    return this.entries;
  }

  /** Does nothing if the index was never loaded. */
  async save(): Promise<void> {
    if (this.entries) await writeAtomic(this.path, JSON.stringify(this.entries));
  }
}
