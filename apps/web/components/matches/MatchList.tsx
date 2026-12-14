'use client';

import { parseAsInteger, useQueryState } from 'nuqs';
import { useMemo } from 'react';
import { EmptyState } from '@/components/ui/EmptyState';
import { Select } from '@/components/ui/Input';
import type { MatchSummary } from '@/lib/api';
import { strings } from '@/lib/strings';
import { FixtureStrip } from './FixtureStrip';
import { formatWeek, groupByWeek, teamsOf } from './match-groups';

const T = strings.matches;

/**
 * The match picker: a team filter (kept in `?team=`) and one list of fixture strips per calendar
 * week, newest week first. Each strip is the link to its replay.
 */
export function MatchList({ matches }: { matches: readonly MatchSummary[] }) {
  const [team, setTeam] = useQueryState('team', parseAsInteger);
  const teams = useMemo(() => teamsOf(matches), [matches]);
  const groups = useMemo(() => groupByWeek(matches, team), [matches, team]);
  const shown = groups.reduce((n, g) => n + g.matches.length, 0);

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
          {T.count(shown)}
        </p>
      </div>
      {groups.length === 0 ? (
        <EmptyState>{T.filterEmpty}</EmptyState>
      ) : (
        groups.map((g) => {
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
    </div>
  );
}
