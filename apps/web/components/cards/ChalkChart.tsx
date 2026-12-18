'use client';

/**
 * The one small chart the generic bar and line cards and the form trend draw with: grouped bars or
 * lines over categories, dashed grid, axis labels, a hover readout and a legend for several series.
 * Hand-drawn SVG at the container's real pixel width, so axis text stays at its set size on a phone.
 * A null is a gap (a missed match), never a zero. The drawing is decorative; every caller also
 * renders a visually hidden table with the same numbers.
 */
import { m } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { ChalkPath } from '@/components/motion/ChalkPath';
import { CHART_NEUTRAL, CHART_TOOLTIP_CLASS, seriesColor } from '@/lib/chart-theme';
import { dur, ease } from '@/lib/motion';
import { useReducedMotion } from '@/lib/use-reduced-motion';

export interface ChalkSeries {
  name: string;
  data: (number | null)[];
}

const HEIGHT = 256;
const MARGIN = { top: 8, right: 8, bottom: 28, left: 44 } as const;
const FONT = 12;
const CHAR_PX = 7;

/** A "nice" axis: round step sizes (1, 2, 5 x 10^n) from the data range, always including zero. */
function niceTicks(min: number, max: number): number[] {
  const lo = Math.min(0, min);
  const hi = Math.max(0, max) || 1;
  const raw = (hi - lo) / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 5, 10].find((m) => m * mag >= raw) ?? 10) * mag;
  const ticks: number[] = [];
  for (let v = Math.floor(lo / step) * step; v < hi + step * 0.999; v += step)
    ticks.push(Math.round(v / step) * step);
  return ticks;
}

const num = (v: number) => String(Number(v.toFixed(2)));

export function ChalkChart({
  kind,
  labels,
  series,
  dotRadius = 3,
  labelOf = (label) => label,
  drawIn = false,
}: {
  kind: 'bar' | 'line';
  labels: string[];
  series: ChalkSeries[];
  dotRadius?: number;
  /** The readout heading for a category (the label by default). */
  labelOf?: (label: string) => string;
  /**
   * Line charts only: the line is chalked on from left to right once on screen, then the last
   * point pulses once. Off by default; at rest the chart is exactly the same either way.
   */
  drawIn?: boolean;
}) {
  const reduced = useReducedMotion();
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(520);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    setWidth(Math.round(el.clientWidth) || 520);
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(
      ([entry]) => entry && setWidth(Math.round(entry.contentRect.width)),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const values = series.flatMap((s) => s.data.filter((v): v is number => v !== null));
  const ticks = niceTicks(Math.min(0, ...values), Math.max(0, ...values));
  const yMin = ticks[0] ?? 0;
  const yMax = ticks[ticks.length - 1] ?? 1;
  const plotW = Math.max(40, width - MARGIN.left - MARGIN.right);
  const plotH = HEIGHT - MARGIN.top - MARGIN.bottom;
  const y = (v: number) => MARGIN.top + plotH - ((v - yMin) / (yMax - yMin || 1)) * plotH;
  const band = plotW / Math.max(1, labels.length);
  const cx = (i: number) => MARGIN.left + band * (i + 0.5);
  const longest = Math.max(1, ...labels.map((l) => l.length));
  const every = Math.max(1, Math.ceil((longest * CHAR_PX + 8) / band));

  function onMove(e: React.PointerEvent<SVGSVGElement>) {
    const x = e.clientX - e.currentTarget.getBoundingClientRect().left - MARGIN.left;
    const i = Math.floor(x / band);
    setHover(i >= 0 && i < labels.length ? i : null);
  }

  return (
    <div>
      {/* The svg is taken out of flow: sized from a measurement of this box, it must never be what sets the box's own minimum width, or a card in a narrow grid column could not shrink. */}
      <div ref={box} className="relative overflow-hidden" style={{ height: HEIGHT }}>
        <svg
          width={width}
          height={HEIGHT}
          aria-hidden="true"
          className="absolute left-0 top-0 block"
          onPointerMove={onMove}
          onPointerLeave={() => setHover(null)}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line
                x1={MARGIN.left}
                x2={MARGIN.left + plotW}
                y1={y(t)}
                y2={y(t)}
                stroke={CHART_NEUTRAL.grid}
                strokeDasharray="3 3"
              />
              <text
                x={MARGIN.left - 6}
                y={y(t)}
                dy="0.32em"
                textAnchor="end"
                fontSize={FONT}
                fill={CHART_NEUTRAL.axis}
              >
                {num(t)}
              </text>
            </g>
          ))}
          {labels.map((l, i) =>
            i % every === 0 ? (
              <text
                key={`${l}-${i}`}
                x={cx(i)}
                y={HEIGHT - 8}
                textAnchor="middle"
                fontSize={FONT}
                fill={CHART_NEUTRAL.axis}
              >
                {l}
              </text>
            ) : null,
          )}
          {hover !== null && (
            <rect
              x={MARGIN.left + band * hover}
              y={MARGIN.top}
              width={band}
              height={plotH}
              fill="var(--slate-2)"
              opacity={0.5}
            />
          )}
          {kind === 'bar'
            ? series.map((s, si) => {
                const group = band * 0.8;
                const bw = group / series.length;
                return s.data.map((v, i) =>
                  v === null ? null : (
                    <rect
                      key={`${s.name}-${i}`}
                      x={cx(i) - group / 2 + bw * si}
                      y={Math.min(y(v), y(0))}
                      width={Math.max(1, bw - 1)}
                      height={Math.abs(y(v) - y(0))}
                      fill={seriesColor(si)}
                    />
                  ),
                );
              })
            : series.map((s, si) => {
                const segments: string[] = [];
                let open = false;
                let lastAt = -1;
                s.data.forEach((v, i) => {
                  if (v === null) {
                    open = false;
                    return;
                  }
                  segments.push(`${open ? 'L' : 'M'}${cx(i).toFixed(1)} ${y(v).toFixed(1)}`);
                  open = true;
                  lastAt = i;
                });
                const lastValue = lastAt >= 0 ? s.data[lastAt] : null;
                return (
                  <g key={s.name} stroke={seriesColor(si)} fill={seriesColor(si)}>
                    {drawIn ? (
                      <ChalkPath d={segments.join('')} inView strokeWidth={2} />
                    ) : (
                      <path d={segments.join('')} fill="none" strokeWidth={2} />
                    )}
                    {s.data.map((v, i) =>
                      v === null ? null : (
                        <circle key={i} cx={cx(i)} cy={y(v)} r={dotRadius} stroke="none" />
                      ),
                    )}
                    {drawIn && !reduced && lastValue !== null && lastValue !== undefined && (
                      <m.circle
                        data-testid="chart-pulse"
                        cx={cx(lastAt)}
                        cy={y(lastValue)}
                        r={dotRadius}
                        fill="none"
                        strokeWidth={1.5}
                        style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
                        initial={{ opacity: 0, scale: 1 }}
                        whileInView={{ opacity: [0, 0.8, 0], scale: [1, 1, 3.5] }}
                        viewport={{ once: true, amount: 0.3 }}
                        transition={{ duration: dur.slow, delay: dur.hero, ease: ease.out }}
                      />
                    )}
                  </g>
                );
              })}
        </svg>
        {hover !== null && (
          <div
            className={`pointer-events-none absolute top-2 z-10 ${CHART_TOOLTIP_CLASS}`}
            style={{ left: Math.min(cx(hover) + 12, Math.max(0, width - 160)) }}
          >
            <p className="font-semibold">{labelOf(labels[hover] ?? '')}</p>
            {series.map((s, si) => (
              <p key={s.name} style={{ color: seriesColor(si) }}>
                {s.name}:{' '}
                {s.data[hover] === null || s.data[hover] === undefined ? 'n/a' : num(s.data[hover])}
              </p>
            ))}
          </div>
        )}
      </div>
      {series.length > 1 && (
        <ul className="mt-2 flex flex-wrap justify-center gap-x-4 text-sm text-chalk">
          {series.map((s, si) => (
            <li key={s.name} className="flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="size-3 rounded-token"
                style={{ background: seriesColor(si) }}
              />
              {s.name}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
