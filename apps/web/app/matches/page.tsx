import { MatchList } from '@/components/matches/MatchList';
import { EmptyState } from '@/components/ui/EmptyState';
import { fetchMatches, type MatchSummary } from '@/lib/api';
import { strings } from '@/lib/strings';

/**
 * Match picker (server). `?comp=` is the shell's competition switcher; the API defaults to the
 * competition-season with the most matches. A dead API shows its own message, not an empty table.
 */
export default async function MatchesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const raw = (await searchParams)['comp'];
  const comp = typeof raw === 'string' && raw !== '' ? raw : undefined;
  const matches: MatchSummary[] | null = await fetchMatches(comp).catch(() => null);
  const T = strings.matches;
  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">{T.title}</h1>
        <p className="text-sm text-ink-muted">{T.intro}</p>
      </div>
      {matches === null ? (
        <p role="alert" className="text-sm text-negative">
          {T.loadError}
        </p>
      ) : matches.length === 0 ? (
        <EmptyState>{T.empty}</EmptyState>
      ) : (
        <MatchList matches={matches} />
      )}
    </div>
  );
}
