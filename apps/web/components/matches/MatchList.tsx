'use client';

import { parseAsInteger, useQueryState } from 'nuqs';
import { useMemo } from 'react';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Select } from '@/components/ui/Input';
import type { MatchSummary } from '@/lib/api';
import { strings } from '@/lib/strings';
import { FixtureStrip } from './FixtureStrip';
import { formatWeek, groupByWeek, teamsOf } from './match-groups';

const T = strings.matches;

/** Weeks shown on first load, and how many more each press of "Show earlier weeks" adds. */
export const FIRST_WEEKS = 2;
export const WEEK_STEP = 4;

/**
 * The match picker: a team filter (kept in `?team=`) and one list of fixture strips per calendar
 * week, newest week first. Each strip is the link to its replay.
 */
export function MatchList({ matches }: { matches: readonly MatchSummary[] }) {
  const [team, setTeam] = useQueryState('team', parseAsInteger);
  const teams = useMemo(() => teamsOf(matches), [matches]);
  const [weeks, setWeeks] = useQueryState('weeks', parseAsInteger.withDefault(FIRST_WEEKS));
  const groups = useMemo(() => groupByWeek(matches, team), [matches, team]);
  // One team's season is at most 38 matches, so it shows in full; the whole league does not.
  const visible = team === null ? groups.slice(0, Math.max(FIRST_WEEKS, weeks)) : groups;
  const total = groups.reduce((n, g) => n + g.matches.length, 0);
  const shown = visible.reduce((n, g) => n + g.matches.length, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-base text-chalk-2">
          {T.teamFilter}
          <Select
            value={team ?? ''}
            onChange={(e) => void setTeam(e.target.value === '' ? null : Number(e.target.value))}
          >
            <option value="">{T.allTeams}</option>
            {teams.map((t) => (
              <option key={t.team_id} value={t.team_id}>
                {t.name}
              </option>
            ))}
          </Select>
        </label>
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
              <h2 className="text-xl">{label}</h2>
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
        <Button onClick={() => void setWeeks(Math.max(FIRST_WEEKS, weeks) + WEEK_STEP)}>
          {T.showEarlier}
        </Button>
      )}
    </div>
  );
}
