'use client';

/**
 * Renderers for the generic card types that need no chart library (the bar and line charts live
 * in charts.tsx so Recharts loads on demand). Row/series shapes (owned by the API builders):
 *
 * - `kpi`            kpis `[{id, label, value, hint?}]`
 * - `table`          rows `[{...}]`; columns from `meta.columns: [{key, label}]`, else the first row's keys
 * - `percentile_bars` rows `[{label, percentile: number | null, display?}]`
 *
 * Accessibility rule for every chart: the drawing is `aria-hidden` and a visually hidden table
 * carries the same numbers, so a screen reader gets data and a sighted user gets the picture.
 */
import type { Card } from '@scoutlens/shared';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { PercentileBar, PercentileLegend } from '@/components/ui/PercentileBar';
import { Stat, StatGrid } from '@/components/ui/Stat';
import { formatPer90 } from '@/lib/format';
import { fixed } from '@/lib/number-text';

export function KpiVisual({ card }: { card: Card }) {
  return (
    <StatGrid className="grid-cols-2 gap-4 sm:grid-cols-3">
      {card.kpis.map((k, i) => (
        <Stat
          key={String(k.id ?? i)}
          label={String(k.label ?? k.id ?? '')}
          value={String(k.value ?? 'n/a')}
          hint={typeof k.hint === 'string' ? k.hint : undefined}
        />
      ))}
    </StatGrid>
  );
}

interface ColumnSpec {
  key: string;
  label: string;
}

function readColumns(card: Card): ColumnSpec[] {
  const declared = card.meta.columns;
  if (Array.isArray(declared)) {
    const cols = declared.flatMap((c: unknown) => {
      const col = c as { key?: unknown; label?: unknown };
      return typeof col.key === 'string'
        ? [{ key: col.key, label: typeof col.label === 'string' ? col.label : col.key }]
        : [];
    });
    if (cols.length > 0) return cols;
  }
  return Object.keys(card.rows[0] ?? {}).map((key) => ({ key, label: key }));
}

/**
 * A table cell as text. The game state card mixes counts of minutes and per-90 figures in one
 * column, so its numbers are set by the row: whole minutes, two decimals for everything else.
 */
function tableCell(card: Card, row: Record<string, unknown>, key: string): string {
  const value = row[key];
  if (value === null || value === undefined) return '–';
  if (card.id === 'game_state' && typeof value === 'number')
    return fixed(value, row.metric_id === 'minutes' ? 0 : 2);
  return String(value);
}

export function TableVisual({ card }: { card: Card }) {
  const columns: Column<Record<string, unknown>>[] = readColumns(card).map((c) => ({
    key: c.key,
    header: c.label,
    cell: (row) => tableCell(card, row, c.key),
  }));
  return (
    <DataTable
      columns={columns}
      rows={card.rows}
      rowKey={(row) => JSON.stringify(row)}
      caption={card.title}
    />
  );
}

/** A row's own figure, when it carries one: a per-90 rate, a percentage or a plain value. */
function rowFigure(r: Record<string, unknown>): string | undefined {
  if (typeof r.display === 'string') return r.display;
  const unit = typeof r.unit === 'string' ? r.unit : '';
  if (typeof r.per90 === 'number') return formatPer90(r.per90, unit || 'per 90');
  const value =
    typeof r.total === 'number' ? r.total : typeof r.value === 'number' ? r.value : null;
  if (value === null) return undefined;
  return unit === '%' ? `${value.toFixed(1)}%` : value.toFixed(2);
}

/**
 * Percentile bars for any card. Each bar shows the figure beside the percentile wherever the row
 * has one. `term` maps a row to a glossary key for its label hint; `legend` replaces the player
 * caption (a team card ranks teams, not players) and `null` drops it.
 */
export function PercentileBarsVisual({
  card,
  term,
  legend,
  note,
  rank = false,
  animate = false,
}: {
  card: Card;
  term?: (row: Record<string, unknown>) => string | undefined;
  legend?: string | null;
  /** One plain line under a row's label, e.g. what a style metric means. */
  note?: (row: Record<string, unknown>) => string | undefined;
  /** The bars are league ranks (a team card): the figure carries the rank, not a percentile. */
  rank?: boolean;
  /** Each bar grows from empty the first time it scrolls into view. Off unless a card asks. */
  animate?: boolean;
}) {
  return (
    <div className="space-y-2">
      {card.rows.map((r, i) => {
        const hint = term?.(r);
        const line = note?.(r);
        return (
          <div key={`${String(r.label)}-${i}`}>
            <PercentileBar
              label={String(r.label ?? '')}
              percentile={typeof r.percentile === 'number' ? r.percentile : null}
              display={rowFigure(r)}
              rank={rank}
              animate={animate}
              {...(hint ? { term: hint } : {})}
            />
            {line && <p className="mt-0.5 text-sm text-chalk-2">{line}</p>}
          </div>
        );
      })}
      {legend === null ? null : legend ? (
        <p className="text-sm text-chalk-2">{legend}</p>
      ) : (
        <PercentileLegend />
      )}
    </div>
  );
}
