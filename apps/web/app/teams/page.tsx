import { EmptyState } from '@/components/ui/EmptyState';
import { LeagueTable } from '@/components/team/LeagueTable';
import { fetchLeagueTable, type LeagueTable as League } from '@/lib/api';
import { strings } from '@/lib/strings';
import { parseComp } from '@/lib/team-params';

/**
 * League table (server). The competition-season comes from `?comp=` (the top-bar switcher sets
 * it); without it the API picks the competition with the most teams. An unknown id is stated, an
 * API outage is an alert, and neither throws.
 */
export default async function TeamsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const comp = parseComp((await searchParams).comp);
  let table: League | null;
  try {
    table = await fetchLeagueTable(comp);
  } catch {
    return (
      <div role="alert" className="mx-auto max-w-3xl rounded-lg border border-negative/50 p-4">
        <p className="font-medium text-negative">{strings.teams.leagueErrorTitle}</p>
        <p className="mt-1 text-sm text-ink-muted">{strings.teams.leagueErrorBody}</p>
      </div>
    );
  }
  if (!table) {
    return (
      <div className="mx-auto max-w-3xl">
        <EmptyState>{strings.teams.unknownComp}</EmptyState>
      </div>
    );
  }
  const name = [table.competition_name, table.season_name].filter(Boolean).join(' ') || table.comp_season;
  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">{strings.teams.leagueTitle}</h1>
        <p className="text-sm text-ink-muted">
          {name}. {strings.teams.leagueIntro}
        </p>
      </div>
      {table.rows.length === 0 ? <EmptyState>{strings.teams.unknownComp}</EmptyState> : <LeagueTable table={table} />}
      {table.caveats.length > 0 && (
        <ul aria-label={strings.card.caveatLabel} className="text-xs text-ink-muted">
          {table.caveats.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
