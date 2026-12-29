/** What every route's script needs, whatever its stops. */
import type { DemoScript } from '@/components/demo/types';
import { fetchMeta, type MatchStats } from '@/lib/api';
import type { DuelTeam } from '@/components/demo/types';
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

/** One side of a match for a head to head; null when a figure is missing. */
export function side(name: string, stats: MatchStats['teams']['home']): DuelTeam | null {
  const { possession_pct: possession, shots, xg, corners, pass_pct: passPct } = stats;
  if (possession === null || xg === null || passPct === null) return null;
  return {
    name,
    reds: stats.red_cards,
    figures: {
      possession: Math.round(possession),
      passes: stats.passes,
      shots,
      xg,
      big: stats.big_chances,
      corners,
      passPct: Math.round(passPct),
      defensive: stats.tackles_interceptions,
    },
  };
}
