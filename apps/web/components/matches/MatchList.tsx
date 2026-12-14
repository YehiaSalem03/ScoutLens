import Link from 'next/link';
import { buttonClass } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import type { MatchSummary } from '@/lib/api';
import { strings } from '@/lib/strings';
import { FixtureStrip } from './FixtureStrip';
import { formatWeek, groupByWeek, teamsOf } from './match-groups';
import { TeamFilter } from './TeamFilter';

const T = strings.matches;

/** Weeks shown on first load, and how many more each press of "Show earlier weeks" adds. */
export const FIRST_WEEKS = 2;
export const WEEK_STEP = 4;

/** `?weeks=` from the URL: a whole number of at least the first page, anything else is the first page. */
export function parseWeeks(raw: string | string[] | undefined): number {
  const n = Number(Array.isArray(raw) ? raw[0] : raw);
  return Number.isInteger(n) && n > FIRST_WEEKS ? n : FIRST_WEEKS;
}

/**
 * The match picker (server): one list of fixture strips per calendar week, newest week first,
 * with a team filter. The whole league is 380 matches, so it opens on the latest weeks and adds
 * more on request; one team's season (about 38 matches) always shows in full. Each strip is the
 * link to its replay, and the count line says how much of the list is on screen.
 */
export function MatchList({
  matches,
  team,
  weeks,
  comp,
}: {
  matches: readonly MatchSummary[];
  team: number | null;
  weeks: number;
  comp?: string | undefined;
}) {
  const groups = groupByWeek(matches, team);
  const visible = team === null ? groups.slice(0, weeks) : groups;
  const total = groups.reduce((n, g) => n + g.matches.length, 0);
  const shown = visible.reduce((n, g) => n + g.matches.length, 0);
  const more = new URLSearchParams({ weeks: String(weeks + WEEK_STEP) });
  if (comp) more.set('comp', comp);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <TeamFilter teams={teamsOf(matches)} />
        <p role="status" className="text-base text-chalk-2">
          {shown < total ? T.showing(shown, total) : T.count(total)}
        </p>
      </div>
      {groups.length === 0 ? (
        <EmptyState>{T.filterEmpty}</EmptyState>
      ) : (
        visible.map((g) => {
          const label = T.weekOf(formatWeek(g.week));
          return (
            <section key={g.week} aria-label={label} className="space-y-2">
              <h2 className="text-lg">{label}</h2>
              <ul aria-label={T.listLabel(label)} className="space-y-2">
                {[...g.matches]
                  .sort((a, b) => a.match_date.localeCompare(b.match_date))
                  .map((m) => (
                    <FixtureStrip key={m.match_id} match={m} />
                  ))}
              </ul>
            </section>
          );
        })
      )}
      {visible.length < groups.length && (
        <Link href={`/matches?${more.toString()}`} className={buttonClass()}>
          {T.showEarlier}
        </Link>
      )}
    </div>
  );
}
