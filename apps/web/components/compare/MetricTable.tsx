'use client';

import type { Card } from '@scoutlens/shared';
import { seriesColor } from '@/lib/chart-theme';
import { strings } from '@/lib/strings';
import { CATEGORY_ORDER, categoryOf, type MetricCategory } from './metric-categories';

export interface ComparedPlayerInfo {
  playerId: number;
  name: string;
  teamName?: string | null;
  positionGroup?: string | null;
  /** The player's role in his group, when the pipeline assigned one. */
  roleLabel?: string | null;
  minutes?: number | null;
}

export interface MetricCell {
  playerId: number;
  value: number | null;
  percentile: number | null;
}

export interface MetricTableRow {
  id: string;
  label: string;
  unit: string;
  kind: string;
  key: boolean;
  polarity: string;
  leaderPlayerId: number | null;
  cells: MetricCell[];
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** The players of a compare card, in the order the API read them (`meta.players`). */
export function readComparedPlayers(card: Card): ComparedPlayerInfo[] {
  const players = card.meta.players;
  if (!Array.isArray(players)) return [];
  return players.flatMap((p: unknown) => {
    const r = p as Record<string, unknown> | null;
    return r && typeof r.player_id === 'number' && typeof r.name === 'string'
      ? [
          {
            playerId: r.player_id,
            name: r.name,
            teamName: typeof r.team_name === 'string' ? r.team_name : null,
            positionGroup: typeof r.position_group === 'string' ? r.position_group : null,
            roleLabel: typeof r.role_label === 'string' ? r.role_label : null,
            minutes: num(r.minutes),
          },
        ]
      : [];
  });
}

/**
 * Narrows the metric_table rows. A malformed row is dropped rather than thrown on, and cells
 * are aligned to `players` so a missing value shows as n/a under the right name.
 */
export function readMetricTable(
  card: Card,
  players: readonly ComparedPlayerInfo[],
): MetricTableRow[] {
  return card.rows.flatMap((r) => {
    if (typeof r.metric_id !== 'string' || typeof r.label !== 'string' || !Array.isArray(r.values))
      return [];
    const values = r.values as Record<string, unknown>[];
    return [
      {
        id: r.metric_id,
        label: r.label,
        unit: typeof r.unit === 'string' ? r.unit : '',
        kind: typeof r.kind === 'string' ? r.kind : 'per90',
        key: r.key === true,
        polarity: typeof r.polarity === 'string' ? r.polarity : 'higher_better',
        leaderPlayerId: num(r.leader_player_id),
        cells: players.map((p) => {
          const v = values.find((x) => x.player_id === p.playerId);
          return { playerId: p.playerId, value: num(v?.value), percentile: num(v?.percentile) };
        }),
      },
    ];
  });
}

function figure(row: MetricTableRow, value: number | null): string {
  if (value === null) return strings.profile.notAvailable;
  return row.kind === 'rate' ? `${value.toFixed(1)}${row.unit || '%'}` : value.toFixed(2);
}

/** How many rows each player leads, for the player cards and the hero takeaway. */
export function countLeads(
  rows: readonly MetricTableRow[],
  players: readonly ComparedPlayerInfo[],
): { playerId: number; leads: number }[] {
  return players.map((p) => ({
    playerId: p.playerId,
    leads: rows.filter((r) => r.leaderPlayerId === p.playerId).length,
  }));
}

/** Rows grouped by category in a fixed order; an empty category is left out. */
export function groupByCategory(
  rows: readonly MetricTableRow[],
): { category: MetricCategory; rows: MetricTableRow[] }[] {
  return CATEGORY_ORDER.flatMap((category) => {
    const inCategory = rows.filter((r) => categoryOf(r.id) === category);
    return inCategory.length > 0 ? [{ category, rows: inCategory }] : [];
  });
}

/** Bar length as a share of the row's scale: rates are out of 100, counts out of the row's largest value. */
function barWidth(row: MetricTableRow, value: number | null): number {
  if (value === null || value <= 0) return 0;
  if (row.kind === 'rate') return Math.min(100, value);
  const max = Math.max(...row.cells.map((c) => c.value ?? 0));
  return max > 0 ? (value / max) * 100 : 0;
}

/**
 * Metrics by category, each row a pair (or trio) of horizontal bars in the players' own colours
 * (the same colours as the radar and the player cards). The leader of a row is marked with a
 * "▲ best" label and a heavier figure, never colour alone, and is decided by the API from the raw
 * figures and the metric's polarity; a lower-is-better row says so.
 */
export function MetricTable({ card }: { card: Card }) {
  const players = readComparedPlayers(card);
  const rows = readMetricTable(card, players);
  return (
    <div className="space-y-5">
      {groupByCategory(rows).map(({ category, rows: group }) => (
        <section
          key={category}
          aria-label={strings.compare.categories[category]}
          className="space-y-1"
        >
          <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
            {strings.compare.categories[category]}
          </h3>
          <div>
            {group.map((row) => (
              <div key={row.id} data-testid="metric-row" className="border-t border-line py-2">
                <p className={`text-sm ${row.key ? 'font-semibold text-ink' : 'text-ink-muted'}`}>
                  {row.label}
                  {row.polarity === 'lower_better' && (
                    <span className="ml-2 text-xs font-normal text-ink-muted">
                      ({strings.compare.lowerBetter})
                    </span>
                  )}
                </p>
                <ul className="mt-1 space-y-1">
                  {row.cells.map((c, i) => {
                    const leader = row.leaderPlayerId === c.playerId;
                    const name = players[i]?.name ?? '';
                    return (
                      <li
                        key={c.playerId}
                        data-leader={leader || undefined}
                        className="flex items-center gap-2 text-sm tabular-nums"
                      >
                        <span
                          className="w-24 shrink-0 truncate text-xs text-ink-muted sm:w-32"
                          title={name}
                        >
                          {name}
                        </span>
                        <span className="relative h-2.5 min-w-8 flex-1 rounded bg-surface-raised">
                          <span
                            className="block h-2.5 rounded"
                            style={{
                              width: `${barWidth(row, c.value)}%`,
                              background: seriesColor(i),
                            }}
                          />
                        </span>
                        <span
                          className={`w-16 shrink-0 text-right ${leader ? 'font-semibold text-ink' : 'text-ink'}`}
                        >
                          {figure(row, c.value)}
                        </span>
                        <span className="w-14 shrink-0 text-xs text-ink-muted">
                          {c.percentile !== null && strings.compare.percentileShort(c.percentile)}
                        </span>
                        <span className="w-14 shrink-0">
                          {leader && (
                            <span
                              className="rounded border border-positive/50 px-1 text-xs font-medium text-positive"
                              title={strings.compare.leader}
                            >
                              <span aria-hidden="true">▲ </span>
                              {strings.compare.leaderMark}
                            </span>
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </section>
      ))}
      <p className="text-xs text-ink-muted">{strings.compare.tableNote}</p>
    </div>
  );
}
