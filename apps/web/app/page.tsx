import { ResultsTable } from '@/components/home/ResultsTable';
import { SearchBar } from '@/components/home/SearchBar';
import { fetchPlayerSearch, type PlayerSearchPage } from '@/lib/api';
import { fetchMeta } from '@/lib/api';
import { homeParamsCache, toSearchParams } from '@/lib/home-params';
import { strings } from '@/lib/strings';

/**
 * Home (server shell). Parses the URL, fetches page 1 for exactly that URL and hands it to the
 * client table: the first paint already has rows and the link is shareable. If the API is down
 * the page still renders and the client table shows its own error state.
 */
export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await homeParamsCache.parse(searchParams);
  const [page, meta] = await Promise.all([
    fetchPlayerSearch(toSearchParams(params)).catch((): PlayerSearchPage | null => null),
    fetchMeta().catch(() => null),
  ]);
  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <h1 className="text-2xl font-semibold">{strings.home.title}</h1>
      <SearchBar />
      <ResultsTable dataVersion={meta?.data_version ?? 'unknown'} initialPage={page} />
    </div>
  );
}
