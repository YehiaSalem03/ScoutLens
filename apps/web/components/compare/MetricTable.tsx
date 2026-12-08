'use client';

import type { Card } from '@scoutlens/shared';
import { strings } from '@/lib/strings';

export interface ComparedPlayerInfo {
  playerId: number;
  name: string;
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
      ? [{ playerId: r.player_id, name: r.name }]
      : [];
  });
}

/**
 * Narrows the metric_table rows. A malformed row is dropped rather than thrown on, and cells
 * are aligned to `players` so a missing value shows as n/a under the right name.
 */
export function readMetricTable(card: Card, players: readonly ComparedPlayerInfo[]): MetricTableRow[] {
  return card.rows.flatMap((r) => {
    if (typeof r.metric_id !== 'string' || typeof r.label !== 'string' || !Array.isArray(r.values)) return [];
    const values = r.values as Record<string, unknown>[];
    return [
      {
        id: r.metric_id,
        label: r.label,
        unit: typeof r.unit === 'string' ? r.unit : '',
        kind: typeof r.kind === 'string' ? r.kind : 'per90',
        key: r.key === true,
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

/**
 * Side-by-side figures. The leader of a row is marked with a word and a weight, never colour
 * alone, and is decided by the API from the raw figures and the metric's polarity.
 */
export function MetricTable({ card }: { card: Card }) {
  const players = readComparedPlayers(card);
  const rows = readMetricTable(card, players);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">{card.title}</caption>
        <thead className="text-xs text-ink-muted">
          <tr>
            <th scope="col" className="py-1 pr-3 font-medium">
              {strings.compare.metric}
            </th>
            {players.map((p) => (
              <th key={p.playerId} scope="col" className="px-2 py-1 font-medium">
                {p.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} data-testid="metric-row" className="border-t border-line">
              <th scope="row" className={`py-1.5 pr-3 text-left ${row.key ? 'font-semibold' : 'font-normal text-ink-muted'}`}>
                {row.label}
              </th>
              {row.cells.map((c) => {
                const leader = row.leaderPlayerId === c.playerId;
                return (
                  <td key={c.playerId} data-leader={leader || undefined} className={`px-2 py-1.5 tabular-nums ${leader ? 'font-semibold text-ink' : ''}`}>
                    <span>{figure(row, c.value)}</span>
                    {c.percentile !== null && (
                      <span className="ml-1 text-xs font-normal text-ink-muted">{strings.compare.percentileShort(c.percentile)}</span>
                    )}
                    {leader && (
                      <span className="ml-1 rounded border border-line px-1 text-xs" title={strings.compare.leader}>
                        <span aria-hidden="true">▲ </span>
                        {strings.compare.leaderMark}
                      </span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-ink-muted">{strings.compare.tableNote}</p>
    </div>
  );
}
