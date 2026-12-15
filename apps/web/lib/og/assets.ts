/**
 * The two public images the previews embed: the StatsBomb logo (licence duty) and the /og.png
 * fallback. Read from disk under the app's working directory (traced into the standalone build by
 * `outputFileTracingIncludes` in next.config.mjs).
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const readAsset = (...parts: string[]): Promise<Buffer> => readFile(join(process.cwd(), ...parts));

const LOGO = ['public', 'statsbomb-logo.png'] as const;
const FALLBACK = ['public', 'og.png'] as const;

/** The logo's native size; the previews scale it, never crop or recolour it. */
export const LOGO_SIZE = { width: 780, height: 125 } as const;

let logo: Promise<string> | null = null;

/** The StatsBomb logo as a data URI, because Satori fetches no relative URLs. */
export function loadLogoDataUri(): Promise<string> {
  logo ??= readAsset(...LOGO)
    .then((buf) => `data:image/png;base64,${buf.toString('base64')}`)
    .catch((e: unknown) => {
      logo = null;
      throw e;
    });
  return logo;
}

/** The generic site preview, served when the data behind a page's own preview could not be read. */
export async function fallbackImage(): Promise<Response> {
  const bytes = await readAsset(...FALLBACK);
  return new Response(new Uint8Array(bytes), {
    headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=300' },
  });
}
