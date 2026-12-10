'use client';

import { parseAsInteger, useQueryState } from 'nuqs';
import { useMemo } from 'react';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { EmptyState } from '@/components/ui/EmptyState';
import { Select } from '@/components/ui/Input';
import { SectionHeader } from '@/components/ui/SectionHeader';
import type { MatchSummary } from '@/lib/api';
import { strings } from '@/lib/strings';
import { formatWeek, groupByWeek, teamsOf } from './match-groups';

const T = strings.matches;

const COLUMNS: readonly Column<MatchSummary>[] = [
  {
    key: 'date',
    header: T.columns.date,
    cell: (m) => m.match_date,
    sortValue: (m) => m.match_date,
    primary: false,
    className: 'w-32 text-ink-muted',
  },
  {
    key: 'match',
    header: T.columns.match,
    cell: (m) => `${m.home.name} v ${m.away.name}`,
    primary: true,
  },
  {
    key: 'score',
    header: T.columns.score,
    cell: (m) =>
      m.home_score === null || m.away_score === null ? '' : `${m.home_score} - ${m.away_score}`,
    align: 'right',
    className: 'w-24 tabular-nums',
  },
];

/**
 * The match picker: a team filter (kept in `?team=`) and one table per calendar week, newest week
 * first. Each row's match name is the link to its replay.
 */
export function MatchList({ matches }: { matches: readonly MatchSummary[] }) {
  const [team, setTeam] = useQueryState('team', parseAsInteger);
  const teams = useMemo(() => teamsOf(matches), [matches]);
  const groups = useMemo(() => groupByWeek(matches, team), [matches, team]);
  const shown = groups.reduce((n, g) => n + g.matches.length, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm text-ink-muted">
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
        <p role="status" className="text-sm text-ink-muted">
          {T.count(shown)}
        </p>
      </div>
      {groups.length === 0 ? (
        <EmptyState>{T.filterEmpty}</EmptyState>
      ) : (
        groups.map((g) => {
          const label = T.weekOf(formatWeek(g.week));
          return (
            <section key={g.week} aria-label={label} className="space-y-1">
              <SectionHeader title={label} />
              <DataTable
                columns={COLUMNS}
                rows={g.matches}
                rowKey={(m) => m.match_id}
                caption={T.groupCaption(label)}
                rowHref={(m) =>
                  `/matches/${m.match_id}/replay?comp=${encodeURIComponent(m.comp_season)}`
                }
                defaultSort={{ key: 'date', dir: 'asc' }}
                rowTestId="match-row"
              />
            </section>
          );
        })
      )}
    </div>
  );
}
