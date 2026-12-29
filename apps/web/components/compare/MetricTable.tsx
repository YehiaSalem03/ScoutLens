'use client';

import { ordinal, shortName, type Card } from '@scoutlens/shared';
import type { CSSProperties } from 'react';
import { m } from 'motion/react';
import { Fill } from '@/components/motion/Fill';
import { dur, spring } from '@/lib/motion';
import { useReducedMotion } from '@/lib/use-reduced-motion';
import { fixed } from '@/lib/number-text';
import { seriesColor } from '@/lib/chart-theme';
import { strings } from '@/lib/strings';
import { CATEGORY_ORDER, categoryOf, type MetricCategory } from './metric-categories';
import { TermLabel } from '@/components/ui/Term';

export interface ComparedPlayerInfo {
  playerId: number;
  name: string;
  /** Last word of the known name, for the narrow row labels. */
  shortName: string;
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
  /** Who the percentile is read against, when the API names them (speed on the ball). */
  poolLabel?: string | null;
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
            shortName:
              typeof r.short_name === 'string' ? r.short_name : shortName({ name: r.name }),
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
          return {
            playerId: p.playerId,
            value: num(v?.value),
            percentile: num(v?.percentile),
            poolLabel: typeof v?.pool_label === 'string' ? v.pool_label : null,
          };
        }),
      },
    ];
  });
}

function figure(row: MetricTableRow, value: number | null): string {
  if (value === null) return strings.profile.notAvailable;
  // Speed on the ball has no figure of its own: its percentile is all that is shown.
  if (row.kind === 'percentile') return ordinal(Math.round(value));
  return row.kind === 'rate' ? `${fixed(value, 1)}${row.unit || '%'}` : fixed(value, 2);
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

/**
 * Bar length as a share of the row's scale: rates are out of 100, counts out of the row's largest
 * value. A lower-is-better row draws the percentile instead (which already reads "high is good"),
 * so the longest bar is always the best; when a player has no percentile it falls back to the
 * smallest figure over this one, which keeps the same order.
 */
export function barWidth(
  row: MetricTableRow,
  value: number | null,
  percentile: number | null,
): number {
  if (value === null) return 0;
  if (row.polarity === 'lower_better') {
    if (percentile !== null) return Math.max(0, Math.min(100, percentile));
    const positives = row.cells.flatMap((c) => (c.value !== null && c.value > 0 ? [c.value] : []));
    if (value <= 0) return 100;
    return positives.length > 0 ? (Math.min(...positives) / value) * 100 : 0;
  }
  if (value <= 0) return 0;
  if (row.kind === 'rate' || row.kind === 'percentile') return Math.min(100, value);
  const max = Math.max(...row.cells.map((c) => c.value ?? 0));
  return max > 0 ? (value / max) * 100 : 0;
}

/**
 * The "best" mark. It pops on `spring.magnet` once the bars have landed (a bar takes `dur.slow` to
 * grow), so the eye reads the bars first and the verdict on them second. The word stays whatever
 * the animation does; the mark is never colour alone.
 */
function LeaderBadge() {
  const reduced = useReducedMotion();
  return (
    <m.span
      data-reveal=""
      className="inline-block rounded-token border border-success/60 px-2 text-sm font-medium text-success"
      title={strings.compare.leader}
      initial={reduced ? false : { scale: 0.5, opacity: 0 }}
      whileInView={{ scale: 1, opacity: 1 }}
      viewport={{ once: true, amount: 0.6 }}
      transition={reduced ? { duration: 0 } : { ...spring.magnet, delay: dur.slow }}
    >
      <span aria-hidden="true">▲ </span>
      {strings.compare.leaderMark}
    </m.span>
  );
}

/**
 * Metrics by category, each row a pair (or trio) of horizontal bars in the players' own colours
 * (the same colours as the radar and the column-head magnets). The leader of a row is marked with
 * a "best" label and a heavier figure, never colour alone, and is decided by the API from the raw
 * figures and the metric's polarity; a lower-is-better row says so and draws percentile bars.
 */
export function MetricTable({ card }: { card: Card }) {
  const players = readComparedPlayers(card);
  const rows = readMetricTable(card, players);
  return (
    <div className="space-y-6">
      {groupByCategory(rows).map(({ category, rows: group }) => (
        <section
          key={category}
          aria-label={strings.compare.categories[category]}
          className="space-y-1"
        >
          <h3 className="text-lg font-semibold text-chalk">
            {strings.compare.categories[category]}
          </h3>
          <div>
            {group.map((row) => (
              <div key={row.id} data-testid="metric-row" className="border-t border-line py-3">
                <p className={`text-base ${row.key ? 'font-semibold text-chalk' : 'text-chalk-2'}`}>
                  <TermLabel label={row.label} />
                  {row.kind === 'percentile' && (
                    <span className="ml-2 text-sm font-normal text-chalk-2">
                      ({strings.compare.percentileRow})
                    </span>
                  )}
                  {row.polarity === 'lower_better' && (
                    <span className="ml-2 text-sm font-normal text-chalk-2">
                      ({strings.compare.lowerBetter})
                    </span>
                  )}
                </p>
                <ul className="mt-2 space-y-2">
                  {row.cells.map((c, i) => {
                    const leader = row.leaderPlayerId === c.playerId;
                    const name = players[i]?.name ?? '';
                    const short = players[i]?.shortName ?? name;
                    const showMeta = c.percentile !== null || leader;
                    return (
                      <li
                        key={c.playerId}
                        data-leader={leader || undefined}
                        className="num grid grid-cols-[6rem_minmax(0,1fr)_3.5rem] items-center gap-x-3 gap-y-1 text-base sm:grid-cols-[7.5rem_minmax(0,1fr)_4rem_9rem]"
                      >
                        <span className="flex min-w-0 items-center gap-2 text-sm text-chalk-2">
                          <span
                            aria-hidden="true"
                            className="size-3 shrink-0 rounded-token"
                            style={{ background: seriesColor(i) }}
                          />
                          <span className="min-w-0 break-words leading-tight" title={name}>
                            {short}
                          </span>
                        </span>
                        <span
                          className="relative h-2.5 min-w-8 rounded-token bg-slate-2"
                          style={{ '--bar': seriesColor(i) } as CSSProperties}
                        >
                          <Fill
                            animate
                            pct={barWidth(row, c.value, c.percentile)}
                            className="block h-2.5 rounded-token bg-[var(--bar)]"
                          />
                        </span>
                        <span
                          className={`text-right ${leader ? 'font-semibold text-chalk' : 'text-chalk'}`}
                        >
                          {figure(row, c.value)}
                        </span>
                        {showMeta && (
                          <span className="col-span-2 col-start-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm whitespace-nowrap text-chalk-2 sm:col-span-1 sm:col-start-auto">
                            {row.kind === 'percentile' && c.poolLabel ? (
                              <span>{strings.compare.ofPool(c.poolLabel)}</span>
                            ) : (
                              c.percentile !== null && (
                                <span>{strings.compare.percentileShort(c.percentile)}</span>
                              )
                            )}
                            {leader && <LeaderBadge />}
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </section>
      ))}
      <p className="text-sm text-chalk-2">{strings.compare.tableNote}</p>
    </div>
  );
}
