/** A shared result read back: every figure on the card comes from the data again. */
import { shortName } from '@scoutlens/shared';
import { demoStrings as S } from '@/lib/strings-demo';
import type { ResultQuery } from './result-link';
import { buildScript } from './script';

/** What a result card says. */
export interface Result {
  query: ResultQuery;
  job: string;
  title: string;
  target: string;
  name: string;
  team: string;
  figures: { label: string; value: string }[];
  /** The chance's xG in per cent, when there is a guess to set it against. */
  xg: number | null;
}

/** Null when the data cannot build the route. */
export async function loadResult(query: ResultQuery): Promise<Result | null> {
  const script = await buildScript(query.route);
  const picked = script?.candidates?.find((c) => c.key === query.pick);
  if (!script || !picked) return null;
  const xg = script.stops.find((s) => s.id === 'move')?.facts['xg'];
  const route = S.routes[query.route];
  return {
    query,
    job: route.name,
    title: route.title,
    target: shortName({ name: String(script.stops[0]!.facts['name']) }),
    name: picked.name,
    team: picked.team,
    figures: picked.figures,
    xg: typeof xg === 'number' ? xg : null,
  };
}
