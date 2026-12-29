/** What every route's script needs, whatever its stops. */
import type { DemoScript } from '@/components/demo/types';
import { fetchMeta } from '@/lib/api';
import { COMP } from './cast';

/** The site's address when others can open it, so a link to it can be posted. */
export function publicSite(value = process.env['SITE_URL']): string | undefined {
  try {
    const url = new URL(value ?? '');
    const local =
      /^(localhost|127\.|0\.0\.0\.0|\[::1\]|10\.|192\.168\.)|\.(local|localhost|test)$/.test(
        url.hostname,
      );
    return url.protocol === 'https:' && !local ? url.origin : undefined;
  } catch {
    return undefined;
  }
}

export const matchDay = (date: string) =>
  new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(date));

/** The matches and players of the demo's season. */
export async function seasonSize(): Promise<DemoScript['season']> {
  const meta = await fetchMeta();
  const matches = meta.competitions.find((c) => c.comp_season === COMP)?.matches_ingested;
  return matches ? { matches, players: meta.age_coverage.players } : undefined;
}
