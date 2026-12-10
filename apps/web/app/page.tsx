import { ResultsTable } from '@/components/home/ResultsTable';
import { SearchBar } from '@/components/home/SearchBar';
import { PageHeader } from '@/components/ui/PageHeader';
import { Stat, StatGrid } from '@/components/ui/Stat';
import { fetchLeagueTable, fetchPlayerSearch, fetchMeta, type PlayerSearchPage } from '@/lib/api';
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
  const [page, meta, table] = await Promise.all([
    fetchPlayerSearch(toSearchParams(params)).catch((): PlayerSearchPage | null => null),
    fetchMeta().catch(() => null),
    fetchLeagueTable(params.comp ?? undefined).catch(() => null),
  ]);
  const matches = meta?.competitions.reduce((sum, c) => sum + c.matches_ingested, 0) ?? null;
  const players = meta?.age_coverage.players ?? null;
  const teams = table?.rows.length ?? null;
  const transferWindow = meta?.competitions.some((c) => c.season.includes('2015')) ?? false;
  const S = strings.home.stats;
  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <PageHeader
        kicker={transferWindow ? strings.home.kicker : strings.home.kickerDefault}
        title={strings.home.title}
        takeaway={strings.home.takeaway}
        stats={
          players !== null || teams !== null || matches !== null ? (
            <StatGrid testId="home-stats" className="max-w-xl">
              {players !== null && (
                <Stat label={S.players} value={players.toLocaleString('en-GB')} />
              )}
              {teams !== null && <Stat label={S.teams} value={teams} />}
              {matches !== null && (
                <Stat label={S.matches} value={matches.toLocaleString('en-GB')} />
              )}
            </StatGrid>
          ) : undefined
        }
      />
      <SearchBar />
      <ResultsTable dataVersion={meta?.data_version ?? 'unknown'} initialPage={page} />
    </div>
  );
}
