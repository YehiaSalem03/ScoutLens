import { MatchList, parseGameweeks } from '@/components/matches/MatchList';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { fetchMatches, type MatchSummary } from '@/lib/api';
import { strings } from '@/lib/strings';

/**
 * Match picker (server). `?comp=` is the shell's competition switcher; the API defaults to the
 * competition-season with the most matches. A failed load shows its own message and a retry, not
 * an empty list.
 */
export default async function MatchesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const raw = query['comp'];
  const comp = typeof raw === 'string' && raw !== '' ? raw : undefined;
  const teamId = Number(Array.isArray(query['team']) ? query['team'][0] : query['team']);
  const team = Number.isInteger(teamId) && teamId > 0 ? teamId : null;
  const matches: MatchSummary[] | null = await fetchMatches(comp).catch(() => null);
  const T = strings.matches;
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header className="space-y-2 border-b-2 border-line pb-5">
        <h1 className="text-3xl">{T.title}</h1>
        <p className="max-w-prose text-base text-chalk-2">{T.intro}</p>
      </header>
      {matches === null ? (
        <ErrorState title={T.loadError} refresh />
      ) : matches.length === 0 ? (
        <EmptyState>{T.empty}</EmptyState>
      ) : (
        <MatchList
          matches={matches}
          team={team}
          gameweeks={parseGameweeks(query['gw'])}
          comp={comp}
        />
      )}
    </div>
  );
}
