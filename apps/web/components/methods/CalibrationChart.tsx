'use client';

/**
 * Calibration of the xG models: for each of ten groups of test shots, the average chance the model
 * gave (across) against the share that scored (up). A model that is right on average sits on the
 * dashed diagonal. Up to three models; they differ by marker shape and line dash as well as
 * colour. Hand-drawn SVG like the other charts, with a visually hidden table carrying the numbers.
 */
import { scaleLinear } from 'd3-scale';
import { useRef } from 'react';
import { MarkTooltip, useMarks } from '@/components/pitch/marks';
import { CHART_NEUTRAL, seriesColor } from '@/lib/chart-theme';
import { strings } from '@/lib/strings';
import { DrawnLine, useSeen } from './DrawnLine';
import type { CalibrationBin } from './methods-data';

export interface CalibrationSeries {
  name: string;
  bins: readonly CalibrationBin[];
}

const W = 480;
const H = 360;
const M = { top: 14, right: 16, bottom: 46, left: 54 } as const;
const DASH = [undefined, '6 3', '2 3'] as const;
const MARKER = ['circle', 'square', 'diamond'] as const;

/** The top of both axes: the largest value rounded up to the next 0.05, so the diagonal stays at 45 degrees. */
export function axisMax(series: readonly CalibrationSeries[]): number {
  const top = Math.max(
    0.05,
    ...series.flatMap((s) => s.bins.flatMap((b) => [b.mean_pred, b.observed])),
  );
  return Math.ceil(top / 0.05) * 0.05;
}

function ticksFor(max: number): number[] {
  const step = max <= 0.2 ? 0.05 : 0.1;
  const out: number[] = [];
  for (let v = 0; v <= max + 1e-9; v += step) out.push(Math.round(v * 100) / 100);
  return out;
}

function Marker({
  shape,
  x,
  y,
  color,
  ...rest
}: { shape: (typeof MARKER)[number]; x: number; y: number; color: string } & Record<
  string,
  unknown
>) {
  const common = { fill: color, stroke: CHART_NEUTRAL.surface, strokeWidth: 1, ...rest };
  if (shape === 'square') return <rect x={x - 4.5} y={y - 4.5} width={9} height={9} {...common} />;
  if (shape === 'diamond')
    return (
      <polygon points={`${x},${y - 6} ${x + 6},${y} ${x},${y + 6} ${x - 6},${y}`} {...common} />
    );
  return <circle cx={x} cy={y} r={5} {...common} />;
}

export function CalibrationChart({ series }: { series: readonly CalibrationSeries[] }) {
  const T = strings.methods.xg;
  const { tip, markProps, svgProps } = useMarks();
  const svg = useRef<SVGSVGElement>(null);
  const seen = useSeen(svg);
  const max = axisMax(series);
  const x = scaleLinear()
    .domain([0, max])
    .range([M.left, W - M.right]);
  const y = scaleLinear()
    .domain([0, max])
    .range([H - M.bottom, M.top]);
  const ticks = ticksFor(max);
  // The diagonal's own label sits under an empty stretch of it: the last two groups lie far apart.
  const labelAt = Math.min(0.25, max * 0.65);
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const box = { minX: 0, minY: 0, width: W, height: H };
  let markIndex = 0;
  return (
    <figure className="space-y-2">
      <div className="relative mx-auto w-full max-w-xl">
        <svg
          ref={svg}
          role="img"
          aria-label={T.chartLabel(series.map((s) => s.name).join(', '))}
          viewBox={`0 0 ${W} ${H}`}
          className="h-auto w-full"
          {...svgProps}
        >
          <g aria-hidden="true">
            {ticks.map((t) => (
              <g key={t}>
                <line
                  x1={M.left}
                  x2={W - M.right}
                  y1={y(t)}
                  y2={y(t)}
                  stroke={CHART_NEUTRAL.grid}
                  strokeWidth={0.6}
                />
                <line
                  y1={M.top}
                  y2={H - M.bottom}
                  x1={x(t)}
                  x2={x(t)}
                  stroke={CHART_NEUTRAL.grid}
                  strokeWidth={0.6}
                />
                <text
                  x={M.left - 8}
                  y={y(t)}
                  textAnchor="end"
                  dominantBaseline="middle"
                  fontSize={12}
                  fill={CHART_NEUTRAL.axis}
                >
                  {pct(t)}
                </text>
                <text
                  x={x(t)}
                  y={H - M.bottom + 16}
                  textAnchor="middle"
                  fontSize={12}
                  fill={CHART_NEUTRAL.axis}
                >
                  {pct(t)}
                </text>
              </g>
            ))}
            <line
              x1={x(0)}
              y1={y(0)}
              x2={x(max)}
              y2={y(max)}
              stroke={CHART_NEUTRAL.axis}
              strokeWidth={1.2}
              strokeDasharray="4 4"
            />
            <text
              data-testid="perfect-label"
              x={x(labelAt) + 8}
              y={y(labelAt) + 14}
              fontSize={12}
              fill={CHART_NEUTRAL.axis}
            >
              {T.diagonal}
            </text>
            <text
              x={(M.left + W - M.right) / 2}
              y={H - 6}
              textAnchor="middle"
              fontSize={13}
              fill={CHART_NEUTRAL.ink}
            >
              {T.xAxis}
            </text>
            <text
              transform={`translate(14 ${(M.top + H - M.bottom) / 2}) rotate(-90)`}
              textAnchor="middle"
              fontSize={13}
              fill={CHART_NEUTRAL.ink}
            >
              {T.yAxis}
            </text>
            {series.map((s, si) => (
              <DrawnLine
                key={s.name}
                points={s.bins.map((b) => [x(b.mean_pred), y(b.observed)])}
                seen={seen}
                width={W}
                height={H}
                stroke={seriesColor(si)}
                strokeWidth={1.6}
                strokeDasharray={DASH[si]}
                opacity={0.8}
              />
            ))}
          </g>
          {series.map((s, si) => (
            <g key={s.name}>
              {s.bins.map((b, bi) => (
                <Marker
                  key={bi}
                  shape={MARKER[si % MARKER.length] ?? 'circle'}
                  x={x(b.mean_pred)}
                  y={y(b.observed)}
                  color={seriesColor(si)}
                  className="cursor-pointer outline-none focus-visible:stroke-[var(--chalk)] focus-visible:stroke-2"
                  {...markProps(
                    markIndex++,
                    { x: x(b.mean_pred), y: y(b.observed) },
                    T.binTip(s.name, b.mean_pred, b.observed),
                  )}
                />
              ))}
            </g>
          ))}
        </svg>
        <MarkTooltip tip={tip} box={box} />
      </div>
      <figcaption className="flex flex-wrap justify-center gap-x-4 text-sm text-chalk-2">
        {series.map((s, si) => (
          <span key={s.name}>
            <span aria-hidden="true" style={{ color: seriesColor(si) }}>
              {['●', '■', '◆'][si]}
            </span>{' '}
            {s.name}
          </span>
        ))}
      </figcaption>
      <div className="sr-only">
        <table>
          <caption>{T.calibrationTitle}</caption>
          <thead>
            <tr>
              <th scope="col" />
              {series.flatMap((s) => [
                <th key={`${s.name}-p`} scope="col">{`${s.name}: ${T.xAxis}`}</th>,
                <th key={`${s.name}-o`} scope="col">{`${s.name}: ${T.yAxis}`}</th>,
              ])}
            </tr>
          </thead>
          <tbody>
            {(series[0]?.bins ?? []).map((_, i) => (
              <tr key={i}>
                <th scope="row">{T.binRow(i + 1)}</th>
                {series.flatMap((s) => [
                  <td key={`${s.name}-p`}>
                    {s.bins[i] ? pct(s.bins[i].mean_pred) : strings.methods.notAvailable}
                  </td>,
                  <td key={`${s.name}-o`}>
                    {s.bins[i] ? pct(s.bins[i].observed) : strings.methods.notAvailable}
                  </td>,
                ])}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
