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

export function TableVisual({ card }: { card: Card }) {
  const columns: Column<Record<string, unknown>>[] = readColumns(card).map((c) => ({
    key: c.key,
    header: c.label,
    cell: (row) => (row[c.key] === null || row[c.key] === undefined ? '–' : String(row[c.key])),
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

export function PercentileBarsVisual({ card }: { card: Card }) {
  return (
    <div className="space-y-2">
      {card.rows.map((r, i) => (
        <PercentileBar
          key={`${String(r.label)}-${i}`}
          label={String(r.label ?? '')}
          percentile={typeof r.percentile === 'number' ? r.percentile : null}
          display={typeof r.display === 'string' ? r.display : undefined}
        />
      ))}
      <PercentileLegend />
    </div>
  );
}
