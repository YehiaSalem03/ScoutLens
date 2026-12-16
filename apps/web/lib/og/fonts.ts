/**
 * Static Archivo files for the link previews. Satori reads TrueType, not the variable woff2 the
 * pages use, so three static weights ship in app/og-fonts (SIL OFL, licence beside them). They are
 * read from disk under the app's working directory; next.config.mjs lists them in
 * `outputFileTracingIncludes` so the standalone build carries them.
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { OG_FONT } from './theme';

export interface OgFont {
  name: string;
  data: ArrayBuffer;
  weight: 400 | 600 | 800;
  style: 'normal';
}

const FILES = [
  { weight: 400, file: 'Archivo-Regular.ttf' },
  { weight: 600, file: 'Archivo-SemiBold.ttf' },
  { weight: 800, file: 'Archivo-ExtraBold.ttf' },
] as const;

let cached: Promise<OgFont[]> | null = null;

async function load(): Promise<OgFont[]> {
  return Promise.all(
    FILES.map(async ({ weight, file }) => {
      const bytes = await readFile(join(process.cwd(), 'app', 'og-fonts', file));
      const data = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      return { name: OG_FONT, data: data as ArrayBuffer, weight, style: 'normal' as const };
    }),
  );
}

/** Loaded once per server process; a failed load is not cached, so the next request retries. */
export function loadOgFonts(): Promise<OgFont[]> {
  cached ??= load().catch((e: unknown) => {
    cached = null;
    throw e;
  });
  return cached;
}
