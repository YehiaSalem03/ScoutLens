import { CompareView } from '@/components/compare/CompareView';
import { Suggestions } from '@/components/compare/Suggestions';
import { buildSuggestions, SUGGESTION_GROUPS } from '@/components/compare/pairings';
import { fetchCompare, fetchMeta, fetchPlayerHeader, fetchPlayerSearch } from '@/lib/api';
import { displayName } from '@/lib/format';
import { cleanIds, compareParamsCache, MIN_COMPARE } from '@/lib/compare-params';
import { DEFAULT_MIN_MINUTES, resolveSort } from '@/lib/home-params';

/** The top three of a position group on that group's lead metric, for the empty screen. */
async function topOf(group: (typeof SUGGESTION_GROUPS)[number], comp: string | undefined) {
  const page = await fetchPlayerSearch({
    comp,
    pos: group,
    minMinutes: DEFAULT_MIN_MINUTES,
    sort: resolveSort({ sort: null, pos: group }),
    dir: 'desc',
    page: 1,
    pageSize: 6,
  }).catch(() => null);
  return { group, rows: page?.items ?? [] };
}

/**
 * Compare (server shell). Reads `?ids=&comp=`, resolves the chip names and, when there are
 * enough players, fetches the dashboard so the first paint already has the cards; with no
 * players it fetches the suggested comparisons instead. Any failure here degrades to the client
 * view fetching for itself (which has its own error state) or to no suggestions.
 */
export default async function ComparePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await compareParamsCache.parse(searchParams);
  const ids = cleanIds(params.ids);
  const comp = params.comp ?? undefined;
  const [meta, headers, dashboard, picks] = await Promise.all([
    fetchMeta().catch(() => null),
    Promise.all(ids.map((id) => fetchPlayerHeader(id, comp).catch(() => null))),
    ids.length >= MIN_COMPARE ? fetchCompare(ids, comp).catch(() => null) : Promise.resolve(null),
    ids.length === 0
      ? Promise.all(SUGGESTION_GROUPS.map((g) => topOf(g, comp)))
      : Promise.resolve([]),
  ]);
  const names: Record<number, string> = {};
  for (const h of headers) if (h) names[h.player_id] = displayName(h);
  return (
    <div className="mx-auto max-w-7xl">
      <CompareView
        dataVersion={meta?.data_version ?? 'unknown'}
        initialNames={names}
        initialDashboard={dashboard}
        suggestions={<Suggestions suggestions={buildSuggestions(picks, comp)} />}
      />
    </div>
  );
}
