import { CompareView } from '@/components/compare/CompareView';
import { fetchCompare, fetchMeta, fetchPlayerHeader } from '@/lib/api';
import { cleanIds, compareParamsCache, MIN_COMPARE } from '@/lib/compare-params';
import { strings } from '@/lib/strings';

/**
 * Compare (server shell). Reads `?ids=&comp=`, resolves the chip names and, when there are
 * enough players, fetches the dashboard so the first paint already has the cards. Any failure
 * here degrades to the client view fetching for itself, which has its own error state.
 */
export default async function ComparePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await compareParamsCache.parse(searchParams);
  const ids = cleanIds(params.ids);
  const comp = params.comp ?? undefined;
  const [meta, headers, dashboard] = await Promise.all([
    fetchMeta().catch(() => null),
    Promise.all(ids.map((id) => fetchPlayerHeader(id, comp).catch(() => null))),
    ids.length >= MIN_COMPARE ? fetchCompare(ids, comp).catch(() => null) : Promise.resolve(null),
  ]);
  const names: Record<number, string> = {};
  for (const h of headers) if (h) names[h.player_id] = h.name;
  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <h1 className="text-2xl font-semibold">{strings.compare.title}</h1>
      <CompareView dataVersion={meta?.data_version ?? 'unknown'} initialNames={names} initialDashboard={dashboard} />
    </div>
  );
}
