import Link from 'next/link';
import { buttonClass } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import type { MatchSummary } from '@/lib/api';
import { strings } from '@/lib/strings';
import { FixtureStrip } from './FixtureStrip';
import { datesOf, formatDate, groupByGameweek, teamsOf } from './match-groups';
import { TeamFilter } from './TeamFilter';

const T = strings.matches;

/** Gameweeks shown on first load, and how many more each press of "Show earlier gameweeks" adds. */
export const FIRST_GAMEWEEKS = 2;
export const GAMEWEEK_STEP = 4;

/** `?gw=` from the URL: a whole number of at least the first page, anything else is the first page. */
export function parseGameweeks(raw: string | string[] | undefined): number {
  const n = Number(Array.isArray(raw) ? raw[0] : raw);
  return Number.isInteger(n) && n > FIRST_GAMEWEEKS ? n : FIRST_GAMEWEEKS;
}

/**
 * The match picker (server): one list of fixture strips per official gameweek, the latest
 * gameweek first, with a team filter. The whole league is 380 matches, so it opens on the latest
 * gameweeks and adds more on request; one team's season (about 38 matches) always shows in full.
 * Each strip is the link to its replay, and the count line says how much of the list is on screen.
 */
export function MatchList({
  matches,
  team,
  gameweeks,
  comp,
}: {
  matches: readonly MatchSummary[];
  team: number | null;
  gameweeks: number;
  comp?: string | undefined;
}) {
  const groups = groupByGameweek(matches, team);
  const visible = team === null ? groups.slice(0, gameweeks) : groups;
  const total = groups.reduce((n, g) => n + g.matches.length, 0);
  const shown = visible.reduce((n, g) => n + g.matches.length, 0);
  const more = new URLSearchParams({ gw: String(gameweeks + GAMEWEEK_STEP) });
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
          const label = g.week === null ? T.noGameweek : T.gameweek(g.week);
          const { from, to, late } = datesOf(g);
          return (
            <section key={g.week ?? 'none'} aria-label={label} className="space-y-2">
              <h2 className="flex flex-wrap items-baseline gap-x-3 text-lg">
                {label}
                {from !== '' && (
                  <span className="text-base font-normal text-chalk-2">
                    {T.gameweekDates(formatDate(from), formatDate(to))}
                  </span>
                )}
              </h2>
              <ul aria-label={T.listLabel(label)} className="space-y-2">
                {[...g.matches]
                  .sort((a, b) => a.match_date.localeCompare(b.match_date))
                  .map((m, i) => (
                    <FixtureStrip
                      key={m.match_id}
                      match={m}
                      late={late.has(m.match_id)}
                      index={i}
                    />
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
