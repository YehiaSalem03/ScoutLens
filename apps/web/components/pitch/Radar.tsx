'use client';

import { CHART_NEUTRAL, seriesColor } from '@/lib/chart-theme';
import { strings } from '@/lib/strings';
import { MarkTooltip, useMarks } from './marks';

export interface RadarSeries {
  name: string;
  /** Percentiles 0-100, one per axis; null = not published (drawn at the centre, said so in the tooltip). */
  values: (number | null)[];
  /**
   * The figure behind each percentile (per 90, or the season total for a count), pre-formatted
   * like "0.35 per 90". Absent or null = the tooltip shows the percentile alone.
   */
  readouts?: (string | null)[];
}

/** The PLAN caps overlays at three: more polygons stop being comparable. */
export const MAX_RADAR_SERIES = 3;

const W = 460;
const H = 340;
const CX = W / 2;
const CY = H / 2;
const RADIUS = 100;
const LABEL_RADIUS = RADIUS + 14;
const RINGS = [25, 50, 75, 100];
const NUMBER_RADIUS = RADIUS + 12;
const LABEL_LINE_CHARS = 14;
const LABEL_MAX_LINES = 3;
/** One dash pattern per overlay so polygons differ by more than colour. */
const DASH = [undefined, '5 3', '1.5 3'] as const;

function polar(index: number, count: number, value: number): { x: number; y: number } {
  return atRadius(index, count, (Math.max(0, Math.min(100, value)) / 100) * RADIUS);
}

function atRadius(index: number, count: number, r: number): { x: number; y: number } {
  const angle = (index / count) * 2 * Math.PI - Math.PI / 2;
  return { x: CX + r * Math.cos(angle), y: CY + r * Math.sin(angle) };
}

/** Wraps an axis label onto up to three short lines; it is never cut off, so "Expected assists" stays whole. */
export function wrapAxisLabel(label: string): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of label.split(/\s+/)) {
    if (line && `${line} ${word}`.length > LABEL_LINE_CHARS) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  if (lines.length <= LABEL_MAX_LINES) return lines;
  return [...lines.slice(0, LABEL_MAX_LINES - 1), lines.slice(LABEL_MAX_LINES - 1).join(' ')];
}

/**
 * Percentile radar, 0-100 with rings at 25/50/75/100. Up to three overlays; vertices are
 * keyboard focusable and a hidden table carries every number.
 */
export function Radar({
  title,
  axes,
  series,
}: {
  title: string;
  axes: readonly string[];
  series: readonly RadarSeries[];
}) {
  const shown = series.slice(0, MAX_RADAR_SERIES);
  const { tip, markProps, svgProps } = useMarks();
  const n = axes.length;
  const label = strings.pitch.radarLabel(
    title,
    shown.map((s) => s.name),
    n,
  );
  const box = { minX: 0, minY: 0, width: W, height: H };
  let markIndex = 0;
  return (
    <figure className="space-y-2">
      <div className="relative mx-auto w-full max-w-lg">
        <svg
          role="img"
          aria-label={label}
          viewBox={`0 0 ${W} ${H}`}
          className="h-auto w-full"
          {...svgProps}
        >
          <g aria-hidden="true">
            {RINGS.map((ring) => (
              <circle
                key={ring}
                cx={CX}
                cy={CY}
                r={(ring / 100) * RADIUS}
                fill="none"
                // The middle of the group is the bold ring, like a pitch's centre circle.
                stroke={ring === 50 ? CHART_NEUTRAL.axis : CHART_NEUTRAL.grid}
                strokeWidth={ring === 50 ? 1 : 0.6}
              />
            ))}
            {axes.map((a, i) => {
              const edge = polar(i, n, 100);
              const text = atRadius(i, n, LABEL_RADIUS);
              const num = atRadius(i, n, NUMBER_RADIUS);
              const anchor = text.x < CX - 4 ? 'end' : text.x > CX + 4 ? 'start' : 'middle';
              const lines = wrapAxisLabel(a);
              return (
                <g key={a}>
                  <line
                    x1={CX}
                    y1={CY}
                    x2={edge.x}
                    y2={edge.y}
                    stroke={CHART_NEUTRAL.grid}
                    strokeWidth={0.6}
                  />
                  <text
                    x={num.x}
                    y={num.y}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fontSize={15}
                    fontWeight={600}
                    fill={CHART_NEUTRAL.axis}
                    className="min-[480px]:hidden"
                  >
                    {i + 1}
                  </text>
                  <text
                    x={text.x}
                    y={text.y}
                    textAnchor={anchor}
                    dominantBaseline="middle"
                    fontSize={12}
                    fill={CHART_NEUTRAL.axis}
                    className="max-[479px]:hidden"
                  >
                    {lines.map((l, li) => (
                      <tspan
                        key={li}
                        x={text.x}
                        dy={li === 0 ? `${-(lines.length - 1) * 0.55}em` : '1.1em'}
                      >
                        {l}
                      </tspan>
                    ))}
                  </text>
                </g>
              );
            })}
          </g>
          {/* Polygons first, none of them pointer targets: a later series must never cover an earlier one's dots. */}
          {shown.map((s, si) => (
            <polygon
              key={s.name}
              points={axes
                .map((_, i) => polar(i, n, s.values[i] ?? 0))
                .map((p) => `${p.x},${p.y}`)
                .join(' ')}
              fill={seriesColor(si)}
              fillOpacity={0.18}
              stroke={seriesColor(si)}
              strokeWidth={2}
              strokeDasharray={DASH[si]}
              pointerEvents="none"
              aria-hidden="true"
            />
          ))}
          {/* Every hit target sits above every polygon, so all series can be hovered and focused. */}
          {shown.map((s, si) => (
            <g key={s.name}>
              {axes.map((axis, i) => {
                const p = polar(i, n, s.values[i] ?? 0);
                return (
                  <circle
                    key={axis}
                    cx={p.x}
                    cy={p.y}
                    r={5}
                    fill={seriesColor(si)}
                    stroke={CHART_NEUTRAL.surface}
                    strokeWidth={1}
                    className="cursor-pointer outline-none focus-visible:stroke-[var(--chalk)] focus-visible:stroke-2"
                    {...markProps(
                      markIndex++,
                      p,
                      strings.pitch.radarTooltip(
                        s.name,
                        axis,
                        s.values[i] ?? null,
                        s.readouts?.[i] ?? null,
                      ),
                    )}
                  />
                );
              })}
            </g>
          ))}
        </svg>
        <MarkTooltip tip={tip} box={box} />
      </div>
      {/* Below 480px the axis names no longer fit round the chart: numbers mark the axes and this list names them. */}
      <ol
        aria-hidden="true"
        data-testid="radar-legend"
        aria-label={strings.pitch.radarLegendLabel}
        className="grid gap-1 text-sm min-[480px]:hidden"
      >
        {axes.map((a, i) => (
          <li key={a} className="flex items-baseline gap-2">
            <span className="num w-5 shrink-0 text-end font-semibold text-chalk-2">{i + 1}</span>
            <span className="min-w-0 flex-1 text-chalk">{a}</span>
            <span className="num text-chalk">
              {shown
                .map((s) =>
                  s.values[i] == null
                    ? strings.profile.notAvailable
                    : Math.round(s.values[i] as number),
                )
                .join(' / ')}
            </span>
          </li>
        ))}
      </ol>
      {shown.length > 1 && (
        <figcaption className="flex flex-wrap justify-center gap-x-4 text-sm text-chalk-2">
          {shown.map((s, si) => (
            <span key={s.name}>
              <span aria-hidden="true" style={{ color: seriesColor(si) }}>
                {['━', '╍', '┅'][si]}
              </span>{' '}
              {s.name}
            </span>
          ))}
        </figcaption>
      )}
      <div className="sr-only">
        <table>
          <caption>{label}</caption>
          <thead>
            <tr>
              <th scope="col">{strings.pitch.dataTable.metric}</th>
              {shown.map((s) => (
                <th key={s.name} scope="col">
                  {s.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {axes.map((a, i) => (
              <tr key={a}>
                <th scope="row">{a}</th>
                {shown.map((s) => (
                  <td key={s.name}>
                    {s.values[i] === null || s.values[i] === undefined
                      ? strings.profile.notAvailable
                      : Math.round(s.values[i] as number)}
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
