'use client';

/**
 * Renderers for the five generic card types. Row/series shapes (owned by the API builders):
 *
 * - `bar`            labels + series `[{name, data: number[]}]` (grouped bars, <= 6 series)
 * - `line`           labels + series `[{name, data: (number | null)[]}]`; null is a gap, not zero
 * - `kpi`            kpis `[{id, label, value, hint?}]`
 * - `table`          rows `[{...}]`; columns from `meta.columns: [{key, label}]`, else the first row's keys
 * - `percentile_bars` rows `[{label, percentile: number | null, display?}]`
 *
 * Accessibility rule for every chart: the drawing is `aria-hidden` and a visually hidden table
 * carries the same numbers, so a screen reader gets data and a sighted user gets the picture.
 */
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { Card } from '@scoutlens/shared';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { PercentileBar, PercentileLegend } from '@/components/ui/PercentileBar';
import { Stat, StatGrid } from '@/components/ui/Stat';
import { CHART_NEUTRAL, chartTooltipProps, seriesColor } from '@/lib/chart-theme';

type Series = { name: string; data: (number | null)[] };

/** Narrow the loose `series` records; anything malformed is dropped rather than crashing the card. */
function readSeries(card: Card): Series[] {
  return card.series.flatMap((s) =>
    typeof s.name === 'string' && Array.isArray(s.data)
      ? [{ name: s.name, data: s.data.map((v) => (typeof v === 'number' ? v : null)) }]
      : [],
  );
}

function chartData(labels: string[], series: Series[]) {
  return labels.map((label, i) => ({
    label,
    ...Object.fromEntries(series.map((s) => [s.name, s.data[i] ?? null])),
  }));
}

function ScreenReaderTable({ card, series }: { card: Card; series: Series[] }) {
  return (
    <div className="sr-only">
      <table>
        <caption>{card.title}</caption>
        <thead>
          <tr>
            <th scope="col" />
            {series.map((s) => (
              <th key={s.name} scope="col">
                {s.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {card.labels.map((label, i) => (
            <tr key={`${label}-${i}`}>
              <th scope="row">{label}</th>
              {series.map((s) => (
                <td key={s.name}>{s.data[i] ?? 'n/a'}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const AXIS = { stroke: CHART_NEUTRAL.axis, fontSize: 12 } as const;
const INITIAL_SIZE = { width: 520, height: 260 } as const;

export function BarVisual({ card }: { card: Card }) {
  const series = readSeries(card);
  const data = chartData(card.labels, series);
  return (
    <figure role="img" aria-label={`${card.title}. ${card.subtitle}`.trim()}>
      <div aria-hidden="true" className="h-64">
        <ResponsiveContainer width="100%" height="100%" initialDimension={INITIAL_SIZE}>
          <BarChart data={data} accessibilityLayer={false}>
            <CartesianGrid stroke={CHART_NEUTRAL.grid} strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="label" {...AXIS} />
            <YAxis {...AXIS} />
            <Tooltip {...chartTooltipProps} />
            {series.length > 1 && <Legend />}
            {series.map((s, i) => (
              <Bar key={s.name} dataKey={s.name} fill={seriesColor(i)} isAnimationActive={false} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <ScreenReaderTable card={card} series={series} />
    </figure>
  );
}

export function LineVisual({ card }: { card: Card }) {
  const series = readSeries(card);
  const data = chartData(card.labels, series);
  return (
    <figure role="img" aria-label={`${card.title}. ${card.subtitle}`.trim()}>
      <div aria-hidden="true" className="h-64">
        <ResponsiveContainer width="100%" height="100%" initialDimension={INITIAL_SIZE}>
          <LineChart data={data} accessibilityLayer={false}>
            <CartesianGrid stroke={CHART_NEUTRAL.grid} strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="label" {...AXIS} />
            <YAxis {...AXIS} />
            <Tooltip {...chartTooltipProps} />
            {series.length > 1 && <Legend />}
            {series.map((s, i) => (
              <Line
                key={s.name}
                dataKey={s.name}
                stroke={seriesColor(i)}
                strokeWidth={2}
                // A missed match is a gap with a marker, never a zero (PLAN section 4, periods row).
                connectNulls={false}
                dot={{ r: 3 }}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <ScreenReaderTable card={card} series={series} />
    </figure>
  );
}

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
