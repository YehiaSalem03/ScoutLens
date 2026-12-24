'use client';

/**
 * The Models section of How it works: one card per model, each with its headline numbers and 95%
 * intervals, the paired differences that decided whether a model shipped, a learning curve, and a
 * link to the full model card. Every number is read from content/methods.json, which
 * `pnpm methods:sync` copies from the aggregate reports under data/ml/reports, so the page cannot
 * drift from what was measured.
 */
import { scaleLinear } from 'd3-scale';
import { ExternalLink } from 'lucide-react';
import { useRef } from 'react';
import { BoardSection } from '@/components/ui/BoardSection';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { CHART_NEUTRAL, seriesColor } from '@/lib/chart-theme';
import { positionLabel } from '@/lib/format';
import { REPO_URL } from '@/lib/repo-url';
import { strings } from '@/lib/strings';
import { DrawnLine, useSeen } from './DrawnLine';
import type { ModelEntry } from './methods-data';

const M = strings.methods.models;
const DASH = [undefined, '6 3', '2 3'] as const;
const MARKER = ['●', '■', '◆'] as const;

type Metric = ModelEntry['metric'];
type Row = ModelEntry['rows'][number];

export function formatValue(v: number, metric: Metric): string {
  return metric.percent ? `${(v * 100).toFixed(metric.digits)}%` : v.toFixed(metric.digits);
}

/** `0.2567 [0.2346, 0.2804]`, or just the value when the report holds a point estimate only. */
export function formatInterval(
  r: { estimate: number; lo: number | null; hi: number | null },
  metric: Metric,
): string {
  const value = formatValue(r.estimate, metric);
  if (r.lo === null || r.hi === null) return value;
  return `${value} [${formatValue(r.lo, metric)}, ${formatValue(r.hi, metric)}]`;
}

/** A signed difference with its interval: `+0.0009 [-0.0038, +0.0055]`. */
export function formatDifference(
  d: { estimate: number; lo: number; hi: number },
  metric: Metric,
): string {
  const signed = (v: number) => `${v >= 0 ? '+' : '-'}${formatValue(Math.abs(v), metric)}`;
  return `${signed(d.estimate)} [${signed(d.lo)}, ${signed(d.hi)}]`;
}

/** One row's interval as a dot on a line, on a scale shared by every row of the table. */
function IntervalBar({ row, domain }: { row: Row; domain: readonly [number, number] }) {
  const W = 150;
  const x = scaleLinear()
    .domain(domain)
    .range([6, W - 6]);
  const lo = row.lo ?? row.estimate;
  const hi = row.hi ?? row.estimate;
  return (
    <svg aria-hidden="true" viewBox={`0 0 ${W} 16`} className="h-4 w-36">
      <line x1={x(domain[0])} x2={x(domain[1])} y1={8} y2={8} stroke={CHART_NEUTRAL.grid} />
      <line x1={x(lo)} x2={x(hi)} y1={8} y2={8} stroke={seriesColor(0)} strokeWidth={2} />
      <circle
        cx={x(row.estimate)}
        cy={8}
        r={4}
        fill={seriesColor(0)}
        stroke={CHART_NEUTRAL.surface}
        strokeWidth={2}
      />
    </svg>
  );
}

/** The roles report names a row by position code and cluster count ("DM_CM, k = 3"). */
function rowName(name: string): string {
  const roles = /^([A-Z_]+), k = (\d+)$/.exec(name);
  return roles ? `${positionLabel(roles[1])}, ${M.roleCount(Number(roles[2]))}` : name;
}

/** The fewest decimals, from `min` up, at which every tick prints as itself, so no two match. */
function tickDigits(ticks: readonly number[], min: number): number {
  let digits = min;
  while (digits < 8 && ticks.some((t) => Math.abs(Number(t.toFixed(digits)) - t) > 1e-9)) digits++;
  return digits;
}

function ResultsTable({ model, name }: { model: ModelEntry; name: string }) {
  const values = model.rows.flatMap((r) => [r.lo ?? r.estimate, r.hi ?? r.estimate]);
  const pad = (Math.max(...values) - Math.min(...values)) * 0.05 || 0.01;
  const domain = [Math.min(...values) - pad, Math.max(...values) + pad] as const;
  const columns: Column<Row>[] = [
    { key: 'model', header: M.colModel, cell: (r) => rowName(r.name) },
    {
      key: 'value',
      header: model.metric.label,
      align: 'right',
      cell: (r) => <span className="num whitespace-nowrap">{formatInterval(r, model.metric)}</span>,
    },
    {
      key: 'range',
      header: M.colRange,
      cell: (r) => <IntervalBar row={r} domain={domain} />,
    },
  ];
  return (
    <DataTable
      columns={columns}
      rows={model.rows}
      rowKey={(r) => r.name}
      caption={M.tableLabel(name)}
      testId={`model-table-${model.id}`}
    />
  );
}

const W = 480;
const H = 280;
const MARGIN = { top: 14, right: 16, bottom: 44, left: 62 } as const;

export function LearningCurve({
  curve,
  name,
  direction,
}: {
  curve: NonNullable<ModelEntry['curve']>;
  name: string;
  direction: Metric['direction'];
}) {
  const svg = useRef<SVGSVGElement>(null);
  const seen = useSeen(svg);
  const all = curve.series.flatMap((s) => s.points);
  const xs = all.map((p) => p.x);
  const ys = all.flatMap((p) => [p.mean - p.sd, p.mean + p.sd]);
  const x = scaleLinear()
    .domain([Math.min(...xs), Math.max(...xs)])
    .range([MARGIN.left, W - MARGIN.right]);
  const y = scaleLinear()
    .domain([Math.min(...ys), Math.max(...ys)])
    .nice()
    .range([H - MARGIN.bottom, MARGIN.top]);
  const yTicks = y.ticks(4);
  const digits = tickDigits(yTicks, y.domain()[1]! - y.domain()[0]! < 0.1 ? 3 : 2);
  return (
    <figure className="space-y-2">
      <svg
        ref={svg}
        role="img"
        aria-label={M.curveLabel(name)}
        viewBox={`0 0 ${W} ${H}`}
        className="mx-auto h-auto w-full max-w-xl"
      >
        <g aria-hidden="true">
          {yTicks.map((t) => (
            <g key={t}>
              <line
                x1={MARGIN.left}
                x2={W - MARGIN.right}
                y1={y(t)}
                y2={y(t)}
                stroke={CHART_NEUTRAL.grid}
                strokeWidth={0.6}
              />
              <text
                x={MARGIN.left - 8}
                y={y(t)}
                textAnchor="end"
                dominantBaseline="middle"
                fontSize={12}
                fill={CHART_NEUTRAL.axis}
              >
                {t.toFixed(digits)}
              </text>
            </g>
          ))}
          {x.ticks(4).map((t) => (
            <text
              key={t}
              x={x(t)}
              y={H - MARGIN.bottom + 16}
              textAnchor="middle"
              fontSize={12}
              fill={CHART_NEUTRAL.axis}
            >
              {t}
            </text>
          ))}
          <text
            x={(MARGIN.left + W - MARGIN.right) / 2}
            y={H - 6}
            textAnchor="middle"
            fontSize={13}
            fill={CHART_NEUTRAL.ink}
          >
            {curve.xLabel}
          </text>
          <text
            transform={`translate(14 ${(MARGIN.top + H - MARGIN.bottom) / 2}) rotate(-90)`}
            textAnchor="middle"
            fontSize={13}
            fill={CHART_NEUTRAL.ink}
          >
            {curve.yLabel}
          </text>
          {curve.series.map((s, i) => (
            <g key={s.name}>
              <path
                d={`M${s.points.map((p) => `${x(p.x)},${y(p.mean - p.sd)}`).join('L')}L${[
                  ...s.points,
                ]
                  .reverse()
                  .map((p) => `${x(p.x)},${y(p.mean + p.sd)}`)
                  .join('L')}Z`}
                fill={seriesColor(i)}
                opacity={0.14}
              />
              <DrawnLine
                points={s.points.map((p) => [x(p.x), y(p.mean)])}
                seen={seen}
                width={W}
                height={H}
                stroke={seriesColor(i)}
                strokeWidth={2}
                strokeDasharray={DASH[i]}
              />
              {s.points.map((p) => (
                <circle
                  key={p.x}
                  cx={x(p.x)}
                  cy={y(p.mean)}
                  r={4}
                  fill={seriesColor(i)}
                  stroke={CHART_NEUTRAL.surface}
                  strokeWidth={2}
                />
              ))}
            </g>
          ))}
        </g>
      </svg>
      <figcaption className="flex flex-wrap justify-center gap-x-4 text-sm text-chalk-2">
        {curve.series.map((s, i) => (
          <span key={s.name}>
            <span aria-hidden="true" style={{ color: seriesColor(i) }}>
              {MARKER[i % MARKER.length]}
            </span>{' '}
            {s.name}
          </span>
        ))}
      </figcaption>
      <p className="text-center text-sm text-chalk-2">
        {M.curveNote(direction === 'lower' ? M.lowerBetter : M.higherBetter)}
      </p>
      <div className="sr-only">
        <table>
          <caption>{M.curveTable(name)}</caption>
          <thead>
            <tr>
              <th scope="col">{curve.xLabel}</th>
              {curve.series.map((s) => (
                <th key={s.name} scope="col">{`${s.name}: ${curve.yLabel}`}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(curve.series[0]?.points ?? []).map((p, i) => (
              <tr key={p.x}>
                <th scope="row">{p.x}</th>
                {curve.series.map((s) => (
                  <td key={s.name}>
                    {s.points[i]
                      ? s.points[i].mean.toFixed(digits + 1)
                      : strings.methods.notAvailable}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}

function PairedList({ model }: { model: ModelEntry }) {
  return (
    <div className="space-y-2">
      <h4 className="text-base font-semibold">{M.pairedTitle}</h4>
      <p className="max-w-prose text-sm text-chalk-2">{M.pairedNote}</p>
      <ul className="space-y-1 text-base">
        {model.paired.map((d) => (
          <li key={d.label} className="flex flex-wrap items-baseline gap-x-3">
            <span>{d.label}</span>
            <span className="num whitespace-nowrap">{formatDifference(d, model.metric)}</span>
            <span className="text-sm text-chalk-2">
              {d.excludes_zero ? M.distinct : M.notDistinct}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ModelCard({ model }: { model: ModelEntry }) {
  const copy = M.list[model.id];
  if (!copy) return null;
  return (
    <article
      aria-labelledby={`model-${model.id}`}
      data-testid={`model-${model.id}`}
      className="space-y-4 rounded-board border border-line bg-slate p-4 md:p-6"
    >
      <header className="space-y-1">
        <h3 id={`model-${model.id}`} className="text-xl">
          {copy.title}
        </h3>
        <p className="max-w-prose text-base text-chalk-2">{copy.what}</p>
        <p className="max-w-prose text-base">
          <span className="font-semibold">{M.verdictLabel}: </span>
          {copy.verdict}
        </p>
      </header>
      <ResultsTable model={model} name={copy.title} />
      {model.paired.length > 0 && <PairedList model={model} />}
      {model.curve && (
        <div className="space-y-2">
          <h4 className="text-base font-semibold">{M.curveTitle}</h4>
          <LearningCurve curve={model.curve} name={copy.title} direction={model.metric.direction} />
        </div>
      )}
      <dl className="flex flex-wrap gap-x-8 gap-y-1 border-t border-line pt-3 text-base">
        {model.facts.map((f) => (
          <div key={f.label} className="flex items-baseline gap-2">
            <dt className="text-chalk-2">{f.label}</dt>
            <dd className="num font-semibold">{f.value}</dd>
          </div>
        ))}
      </dl>
      <a
        href={`${REPO_URL}/blob/main/${model.card}`}
        className="inline-flex items-center gap-1.5 text-base underline"
        target="_blank"
        rel="noreferrer"
      >
        {M.cardLink}
        <ExternalLink aria-hidden="true" className="size-4" />
      </a>
    </article>
  );
}

export function ModelsSection({ models }: { models: readonly ModelEntry[] }) {
  if (models.length === 0) return null;
  return (
    <BoardSection reveal id="models" title={M.title} finding={M.finding}>
      <div className="space-y-5">
        <p className="max-w-prose text-base">{M.intro}</p>
        {models.map((m) => (
          <ModelCard key={m.id} model={m} />
        ))}
        <p className="text-sm text-chalk-2">{M.cardNote}</p>
      </div>
    </BoardSection>
  );
}
