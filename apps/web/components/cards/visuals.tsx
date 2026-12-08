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
import { scaleLinear } from 'd3-scale';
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
import { CHART_NEUTRAL, percentileColor, seriesColor } from '@/lib/chart-theme';
import { strings } from '@/lib/strings';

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
            <Tooltip contentStyle={{ background: CHART_NEUTRAL.surface, border: 'none' }} />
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
            <Tooltip contentStyle={{ background: CHART_NEUTRAL.surface, border: 'none' }} />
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
    <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
      {card.kpis.map((k, i) => (
        <div key={String(k.id ?? i)} className="rounded-md bg-surface-raised p-3">
          <dt className="text-xs text-ink-muted">{String(k.label ?? k.id ?? '')}</dt>
          <dd className="text-2xl font-semibold tabular-nums">{String(k.value ?? 'n/a')}</dd>
          {typeof k.hint === 'string' && <dd className="text-xs text-ink-muted">{k.hint}</dd>}
        </div>
      ))}
    </dl>
  );
}

interface Column {
  key: string;
  label: string;
}

function readColumns(card: Card): Column[] {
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
  const columns = readColumns(card);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">{card.title}</caption>
        <thead className="text-xs text-ink-muted">
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col" className="px-2 py-1.5 font-medium">
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {card.rows.map((row, i) => (
            <tr key={i} className="border-t border-line">
              {columns.map((c) => (
                <td key={c.key} className="px-2 py-1.5 tabular-nums">
                  {row[c.key] === null || row[c.key] === undefined ? '–' : String(row[c.key])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * One horizontal bar per metric, length = percentile on a fixed 0-100 axis. The number is always
 * printed beside the bar (colour is a hint, never the only carrier of meaning).
 */
export function PercentileBar({
  label,
  percentile,
  display,
}: {
  label: string;
  percentile: number | null;
  display?: string;
}) {
  const width = scaleLinear().domain([0, 100]).range([0, 100]).clamp(true);
  const text = percentile === null ? strings.home.noPercentile : String(Math.round(percentile));
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percentile ?? undefined}
      aria-valuetext={percentile === null ? strings.home.noPercentile : `${text} percentile`}
      className="flex items-center gap-2 text-xs"
    >
      <span className="w-28 shrink-0 truncate text-ink-muted" title={label}>
        {label}
      </span>
      <span className="h-2 flex-1 rounded bg-surface-raised">
        <span
          className="block h-2 rounded"
          style={{
            width: `${percentile === null ? 0 : width(percentile)}%`,
            background: percentileColor(percentile),
          }}
        />
      </span>
      <span className="w-14 text-right tabular-nums text-ink">{display ?? text}</span>
    </div>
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
    </div>
  );
}
