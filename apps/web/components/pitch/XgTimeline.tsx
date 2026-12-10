'use client';

import { scaleLinear } from 'd3-scale';
import { seriesColor } from '@/lib/chart-theme';
import { strings } from '@/lib/strings';
import { MarkTooltip, useMarks } from './marks';
import { ShapeMark } from './shapes';

export interface TimelineShot {
  minute: number;
  xg: number;
  isGoal?: boolean;
}
export interface TimelineSeries {
  name: string;
  shots: readonly TimelineShot[];
}

/** Running xG after each shot, in minute order. A step: xG only changes when a shot is taken. */
export function cumulativeXg(
  shots: readonly TimelineShot[],
): { minute: number; xg: number; total: number; isGoal: boolean }[] {
  let total = 0;
  return [...shots]
    .sort((a, b) => a.minute - b.minute)
    .map((s) => {
      total += s.xg;
      return { minute: s.minute, xg: s.xg, total, isGoal: s.isGoal === true };
    });
}

const W = 520;
const H = 260;
const M = { top: 16, right: 16, bottom: 32, left: 40 };
/** Match length drawn when no shot is later; extra time stretches the axis instead of clipping. */
const REGULATION_MINUTES = 90;
const GOAL_RADIUS = 5;
const SHOT_RADIUS = 2.5;

/**
 * Cumulative xG step lines (one per team) with goal markers. A line that ends flat to the
 * last minute is correct: xG does not decay between shots.
 */
export function XgTimeline({ series }: { series: readonly TimelineSeries[] }) {
  const { tip, markProps, svgProps } = useMarks();
  const lines = series.map((s) => ({ name: s.name, steps: cumulativeXg(s.shots) }));
  const lastMinute = Math.max(
    REGULATION_MINUTES,
    ...lines.flatMap((l) => l.steps.map((p) => p.minute)),
  );
  const maxXg = Math.max(0.5, ...lines.map((l) => l.steps.at(-1)?.total ?? 0));
  const x = scaleLinear()
    .domain([0, lastMinute])
    .range([M.left, W - M.right]);
  const y = scaleLinear()
    .domain([0, maxXg])
    .range([H - M.bottom, M.top])
    .nice();
  const summary = lines
    .map((l) => `${l.name} ${(l.steps.at(-1)?.total ?? 0).toFixed(2)}`)
    .join(', ');
  const label = strings.pitch.xgTimelineLabel(summary);
  const box = { minX: 0, minY: 0, width: W, height: H };
  let markIndex = 0;
  return (
    <figure className="space-y-2">
      <div className="relative">
        <svg
          role="img"
          aria-label={label}
          viewBox={`0 0 ${W} ${H}`}
          className="h-auto w-full"
          {...svgProps}
        >
          <g aria-hidden="true" fontSize={11} fill="var(--ink-muted)">
            {y.ticks(5).map((t) => (
              <g key={t}>
                <line
                  x1={M.left}
                  x2={W - M.right}
                  y1={y(t)}
                  y2={y(t)}
                  stroke="var(--line)"
                  strokeDasharray="3 3"
                />
                <text x={M.left - 6} y={y(t)} textAnchor="end" dominantBaseline="middle">
                  {t}
                </text>
              </g>
            ))}
            {x.ticks(6).map((t) => (
              <text key={t} x={x(t)} y={H - M.bottom + 16} textAnchor="middle">
                {t}'
              </text>
            ))}
          </g>
          {lines.map((l, li) => {
            const color = seriesColor(li);
            const path = [`M${x(0)} ${y(0)}`];
            for (const p of l.steps) {
              path.push(`H${x(p.minute)}`, `V${y(p.total)}`);
            }
            path.push(`H${x(lastMinute)}`);
            return (
              <g key={l.name}>
                <path
                  d={path.join('')}
                  fill="none"
                  stroke={color}
                  strokeWidth={2}
                  strokeDasharray={li === 1 ? '6 3' : undefined}
                  aria-hidden="true"
                />
                {l.steps.map((p) => {
                  const cx = x(p.minute);
                  const cy = y(p.total);
                  const text = strings.pitch.timelineTooltip({
                    series: l.name,
                    minute: p.minute,
                    xg: p.xg,
                    total: p.total,
                    goal: p.isGoal,
                  });
                  return (
                    <ShapeMark
                      key={`${p.minute}-${p.total}`}
                      shape={p.isGoal ? 'diamond' : 'circle'}
                      cx={cx}
                      cy={cy}
                      r={p.isGoal ? GOAL_RADIUS : SHOT_RADIUS}
                      fill={color}
                      stroke="var(--canvas)"
                      strokeWidth={1}
                      className="outline-none focus-visible:stroke-[var(--ink)] focus-visible:stroke-2"
                      {...markProps(markIndex++, { x: cx, y: cy }, text)}
                    />
                  );
                })}
              </g>
            );
          })}
        </svg>
        <MarkTooltip tip={tip} box={box} />
      </div>
      <figcaption className="flex flex-wrap gap-x-4 text-xs text-ink-muted">
        {lines.map((l, li) => (
          <span key={l.name}>
            <span aria-hidden="true" style={{ color: seriesColor(li) }}>
              {li === 1 ? '╍' : '━'}
            </span>{' '}
            {l.name}
          </span>
        ))}
        <span>◆ {strings.pitch.dataTable.goal}</span>
      </figcaption>
      <div className="sr-only">
        <table>
          <caption>{label}</caption>
          <thead>
            <tr>
              <th scope="col">{strings.pitch.dataTable.team}</th>
              <th scope="col">{strings.pitch.dataTable.minuteHeader}</th>
              <th scope="col">{strings.pitch.dataTable.xg}</th>
              <th scope="col">{strings.pitch.dataTable.total}</th>
            </tr>
          </thead>
          <tbody>
            {lines.flatMap((l) =>
              l.steps.map((p) => (
                <tr key={`${l.name}-${p.minute}-${p.total}`}>
                  <th scope="row">{l.name}</th>
                  <td>{p.minute}</td>
                  <td>{p.xg.toFixed(2)}</td>
                  <td>{p.total.toFixed(2)}</td>
                </tr>
              )),
            )}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
