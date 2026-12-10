'use client';

import { seriesColor } from '@/lib/chart-theme';
import { strings } from '@/lib/strings';
import { MarkTooltip, useMarks } from './marks';

export interface RadarSeries {
  name: string;
  /** Percentiles 0-100, one per axis; null = not published (drawn at the centre, said so in the tooltip). */
  values: (number | null)[];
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
              <polygon
                key={ring}
                points={axes
                  .map((_, i) => {
                    const p = polar(i, n, ring);
                    return `${p.x},${p.y}`;
                  })
                  .join(' ')}
                fill="none"
                stroke="var(--line)"
                strokeWidth={ring === 100 ? 1 : 0.6}
              />
            ))}
            {axes.map((a, i) => {
              const edge = polar(i, n, 100);
              const text = atRadius(i, n, LABEL_RADIUS);
              const anchor = text.x < CX - 4 ? 'end' : text.x > CX + 4 ? 'start' : 'middle';
              const lines = wrapAxisLabel(a);
              return (
                <g key={a}>
                  <line
                    x1={CX}
                    y1={CY}
                    x2={edge.x}
                    y2={edge.y}
                    stroke="var(--line)"
                    strokeWidth={0.6}
                  />
                  <text
                    x={text.x}
                    y={text.y}
                    textAnchor={anchor}
                    dominantBaseline="middle"
                    fontSize={11}
                    fill="var(--ink-muted)"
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
          {shown.map((s, si) => {
            const color = seriesColor(si);
            const points = axes.map((_, i) => polar(i, n, s.values[i] ?? 0));
            return (
              <g key={s.name}>
                <polygon
                  points={points.map((p) => `${p.x},${p.y}`).join(' ')}
                  fill={color}
                  fillOpacity={0.18}
                  stroke={color}
                  strokeWidth={2}
                  strokeDasharray={DASH[si]}
                  aria-hidden="true"
                />
                {points.map((p, i) => (
                  <circle
                    key={axes[i]}
                    cx={p.x}
                    cy={p.y}
                    r={4}
                    fill={color}
                    stroke="var(--canvas)"
                    strokeWidth={1}
                    className="outline-none focus-visible:stroke-[var(--ink)] focus-visible:stroke-2"
                    {...markProps(
                      markIndex++,
                      p,
                      strings.pitch.radarTooltip(s.name, axes[i] ?? '', s.values[i] ?? null),
                    )}
                  />
                ))}
              </g>
            );
          })}
        </svg>
        <MarkTooltip tip={tip} box={box} />
      </div>
      {shown.length > 1 && (
        <figcaption className="flex flex-wrap justify-center gap-x-4 text-xs text-ink-muted">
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
