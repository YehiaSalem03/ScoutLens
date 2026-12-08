import Link from 'next/link';
import { EmptyState } from '@/components/ui/EmptyState';
import { fetchMatches, type MatchSummary } from '@/lib/api';
import { strings } from '@/lib/strings';

/**
 * Match picker (server). `?comp=` is the shell's competition switcher; the API defaults to the
 * competition-season with the most matches. A dead API shows its own message, not an empty table.
 */
export default async function MatchesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = (await searchParams)['comp'];
  const comp = typeof raw === 'string' && raw !== '' ? raw : undefined;
  const matches: MatchSummary[] | null = await fetchMatches(comp).catch(() => null);
  const T = strings.matches;
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">{T.title}</h1>
        <p className="text-sm text-ink-muted">{T.intro}</p>
      </div>
      {matches === null ? (
        <p role="alert" className="text-sm text-negative">{T.loadError}</p>
      ) : matches.length === 0 ? (
        <EmptyState>{T.empty}</EmptyState>
      ) : (
        <div className="overflow-x-auto">
          <table data-testid="match-list" className="w-full text-left text-sm tabular-nums">
            <caption className="sr-only">{T.caption}</caption>
            <thead className="text-xs text-ink-muted">
              <tr>
                <th scope="col" className="py-2 pr-3">{T.columns.date}</th>
                <th scope="col" className="py-2 pr-3">{T.columns.match}</th>
                <th scope="col" className="py-2 pr-3">{T.columns.score}</th>
                <th scope="col" className="py-2"><span className="sr-only">{T.columns.replay}</span></th>
              </tr>
            </thead>
            <tbody>
              {matches.map((m) => {
                const label = `${m.home.name} v ${m.away.name}`;
                return (
                  <tr key={m.match_id} className="border-t border-line" data-testid="match-row">
                    <td className="py-2 pr-3 text-ink-muted">{m.match_date}</td>
                    <td className="py-2 pr-3">{label}</td>
                    <td className="py-2 pr-3">{m.home_score === null || m.away_score === null ? '' : `${m.home_score} - ${m.away_score}`}</td>
                    <td className="py-2 text-right">
                      <Link href={`/matches/${m.match_id}/replay?comp=${encodeURIComponent(m.comp_season)}`} aria-label={T.replayLink(label)} className="text-brand-500 hover:underline">
                        {T.columns.replay}
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
