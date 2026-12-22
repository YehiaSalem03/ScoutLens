/**
 * What the normal build looks like on disk, so the frozen build can prove it changed none of it.
 *
 * Design position: path, size and content hash. Times are left out because a tool may touch a file without
 * changing it, and only a changed, added or removed file matters.
 */
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';

export type Fingerprint = Map<string, string>;

async function hashFile(path: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer);
  return hash.digest('hex');
}

/** Every file under the given files and folders. A path that does not exist has no entry. */
export async function fingerprint(paths: readonly string[]): Promise<Fingerprint> {
  const found: Fingerprint = new Map();
  const visit = async (path: string): Promise<void> => {
    let info;
    try {
      info = await stat(path);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
      throw error;
    }
    if (info.isDirectory()) {
      for (const name of await readdir(path)) await visit(join(path, name));
      return;
    }
    found.set(path, `${info.size}:${await hashFile(path)}`);
  };
  for (const path of paths) await visit(path);
  return found;
}

export function fingerprintChanges(before: Fingerprint, after: Fingerprint): string[] {
  const all = [...new Set([...before.keys(), ...after.keys()])].sort();
  return all.flatMap((path) => {
    if (before.get(path) === after.get(path)) return [];
    const what = !before.has(path) ? 'added' : !after.has(path) ? 'removed' : 'changed';
    return [`the frozen build must not touch this file, but it was ${what}: ${path}`];
  });
}
