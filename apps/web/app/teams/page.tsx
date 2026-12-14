import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { LeagueTable } from '@/components/team/LeagueTable';
import { leagueStory } from '@/components/team/league-story';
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
      <ErrorState title={strings.teams.leagueErrorTitle} className="mx-auto max-w-3xl">
        {strings.teams.leagueErrorBody}
      </ErrorState>
    );
  }
  if (!table) {
    return (
      <div className="mx-auto max-w-3xl">
        <EmptyState>{strings.teams.unknownComp}</EmptyState>
      </div>
    );
  }
  const name =
    [table.competition_name, table.season_name].filter(Boolean).join(' ') || table.comp_season;
  const story = leagueStory(table.rows);
  const finding = story
    ? strings.teams.finding(
        { name: story.over.row.name, points: story.over.points },
        story.under ? { name: story.under.row.name, points: story.under.points } : null,
      )
    : strings.teams.findingLevel;
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="space-y-2 border-b-2 border-line pb-5">
        <h1 className="text-3xl">{strings.teams.leagueTitle}</h1>
        {table.rows.length > 0 && (
          <p data-testid="league-finding" className="max-w-prose text-xl leading-snug text-chalk">
            {finding}
          </p>
        )}
        <p className="text-base text-chalk-2">
          {name}. {strings.teams.leagueIntro}
        </p>
      </header>
      {table.rows.length === 0 ? (
        <EmptyState>{strings.teams.unknownComp}</EmptyState>
      ) : (
        <LeagueTable table={table} />
      )}
      {table.caveats.length > 0 && (
        <ul aria-label={strings.card.caveatLabel} className="text-sm text-chalk-2">
          {table.caveats.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
