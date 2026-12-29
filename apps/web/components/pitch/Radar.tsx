'use client';

import { CHART_NEUTRAL, seriesColor } from '@/lib/chart-theme';
import {
  atRadius as atRadiusIn,
  polar as polarIn,
  wrapAxisLabel,
} from '@/lib/charts/radar-geometry';
import { Fragment, type RefObject } from 'react';
import { useAnimatedValues } from '@/components/motion/use-animated-values';
import { strings } from '@/lib/strings';
import { useReducedMotion } from '@/lib/use-reduced-motion';
import { MarkTooltip, useMarks, type MarkProps } from './marks';
import { useRadarFocus } from './radar-focus';

export interface RadarSeries {
  name: string;
  /** Percentiles 0-100, one per axis; null = not published (drawn at the centre, said so in the tooltip). */
  values: (number | null)[];
  /**
   * The figure behind each percentile (per 90, or the season total for a count), pre-formatted
   * like "0.35 per 90". Absent or null = the tooltip shows the percentile alone.
   */
  readouts?: (string | null)[];
  /** Where the figure stands, in words; absent or null = the tooltip gives the percentile. */
  standings?: (string | null)[];
}

/** Overlays are capped at three: more polygons stop being comparable. */
export const MAX_RADAR_SERIES = 3;

const W = 460;
const H = 340;
const CX = W / 2;
const CY = H / 2;
const RADIUS = 100;
const FRAME = { cx: CX, cy: CY, radius: RADIUS } as const;
const LABEL_RADIUS = RADIUS + 14;
const RINGS = [25, 50, 75, 100];
const NUMBER_RADIUS = RADIUS + 12;
/** A point nearer the centre than this sits under the other overlays' dots and the spokes. */
const CENTRE = 5;
/** One dash pattern per overlay so polygons differ by more than colour. */
const DASH = [undefined, '5 3', '1.5 3'] as const;

const polar = (index: number, count: number, value: number) => polarIn(FRAME, index, count, value);
const atRadius = (index: number, count: number, r: number) => atRadiusIn(FRAME, index, count, r);

/** Seconds between one overlay starting to grow and the next. */
const SERIES_DELAY = 0.25;
/** An overlay that is not the focused one. */
const DIMMED = 0.25;

/** Fades an overlay that is not the focused one; nothing is dimmed when none is picked. */
function useDim(si: number) {
  const { focused } = useRadarFocus();
  const reduced = useReducedMotion();
  return {
    opacity: focused !== null && focused !== si ? DIMMED : 1,
    transition: reduced ? undefined : 'opacity var(--dur-2) ease-out',
  };
}

/**
 * One overlay's shape. It grows out of the centre once on screen (the next overlay a beat later)
 * and its outline is chalked on while it grows; at rest it is exactly the data. The last animated
 * number is the outline's progress, so both finish together.
 */
function SeriesPolygon({ s, si, axes }: { s: RadarSeries; si: number; axes: readonly string[] }) {
  const n = axes.length;
  const target = [...axes.map((_, i) => s.values[i] ?? 0), 1];
  const { ref, values } = useAnimatedValues(target, { delay: SERIES_DELAY * si });
  const progress = values[n] ?? 1;
  const drawing = progress < 1;
  const dim = useDim(si);
  return (
    <g ref={ref as RefObject<SVGGElement>} style={dim}>
      <polygon
        points={axes
          .map((_, i) => polar(i, n, values[i] ?? 0))
          .map((p) => `${p.x},${p.y}`)
          .join(' ')}
        fill={seriesColor(si)}
        fillOpacity={0.18}
        stroke={seriesColor(si)}
        strokeWidth={2}
        strokeDasharray={drawing ? `${progress} 1` : DASH[si]}
        pathLength={drawing ? 1 : undefined}
        pointerEvents="none"
        aria-hidden="true"
      />
    </g>
  );
}

/** One overlay's dots: the hit targets, moving with its shape and resting on the exact vertices. */
function SeriesDots({
  s,
  si,
  axes,
  markBase,
  markProps,
}: {
  s: RadarSeries;
  si: number;
  axes: readonly string[];
  markBase: number;
  markProps: (index: number, anchor: { x: number; y: number }, text: string) => MarkProps;
}) {
  const n = axes.length;
  const target = [...axes.map((_, i) => s.values[i] ?? 0), 1];
  const { ref, values } = useAnimatedValues(target, { delay: SERIES_DELAY * si });
  const dim = useDim(si);
  return (
    <g ref={ref as RefObject<SVGGElement>} style={dim}>
      {axes.map((axis, i) => {
        const p = polar(i, n, values[i] ?? 0);
        return (
          <Fragment key={axis}>
            {(s.values[i] ?? 0) < CENTRE && (
              // A ring round a point at the centre, one size per overlay, so it is still seen.
              <circle
                data-testid="radar-centre-ring"
                cx={p.x}
                cy={p.y}
                r={9 + 3 * si}
                fill="none"
                stroke={seriesColor(si)}
                strokeWidth={1.5}
                pointerEvents="none"
                aria-hidden="true"
              />
            )}
            <circle
              cx={p.x}
              cy={p.y}
              r={5}
              fill={seriesColor(si)}
              stroke={CHART_NEUTRAL.surface}
              strokeWidth={1}
              className="cursor-pointer outline-none focus-visible:stroke-[var(--chalk)] focus-visible:stroke-2"
              {...markProps(
                markBase + i,
                p,
                strings.pitch.radarTooltip(
                  s.name,
                  axis,
                  s.values[i] ?? null,
                  s.readouts?.[i] ?? null,
                  s.standings?.[i] ?? null,
                ),
              )}
            />
          </Fragment>
        );
      })}
    </g>
  );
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
            <SeriesPolygon key={s.name} s={s} si={si} axes={axes} />
          ))}
          {/* Every hit target sits above every polygon, so all series can be hovered and focused. */}
          {shown.map((s, si) => (
            <SeriesDots
              key={s.name}
              s={s}
              si={si}
              axes={axes}
              markBase={si * n}
              markProps={markProps}
            />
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
