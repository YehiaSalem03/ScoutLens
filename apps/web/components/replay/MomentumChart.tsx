'use client';

import { scaleLinear } from 'd3-scale';
import { m } from 'motion/react';
import { useId, useState } from 'react';
import { seriesColor } from '@/lib/chart-theme';
import { dur, ease } from '@/lib/motion';
import { strings } from '@/lib/strings';
import { useReducedMotion } from '@/lib/use-reduced-motion';
import type { MomentumGoal, MomentumPoint } from './replay-model';

const W = 520;
const H = 200;
const M = { top: 12, right: 16, bottom: 28, left: 40 };
const REGULATION_MINUTES = 90;

/**
 * Rolling 5-minute xT per side, one point per match minute. Both lines share one axis (not a
 * mirrored one) so a team's own level reads directly; the hidden table has every point. A goal is
 * a ring on the scoring team's line at its minute, with the scorer and minute in its hover tooltip
 * and in the hidden list below, so the marker never rides on hover alone (the drawing is one
 * labelled image, so the rings are not tab stops of their own). When a new minute arrives only
 * its segment draws in; the line itself is one path with the same numbers as ever, and a mask
 * hides the not-yet-drawn newest segment, so the dashes of the away line stay unbroken.
 */
export function MomentumChart({
  points,
  names,
  goals = [],
}: {
  points: readonly MomentumPoint[];
  names: Record<'home' | 'away', string>;
  goals?: readonly MomentumGoal[];
}) {
  const R = strings.replay;
  const reduced = useReducedMotion();
  const maskId = useId().replace(/:/g, '');
  // The newest minute on the board when the chart appeared: only minutes after it draw in.
  const [baseline] = useState(() => points.at(-1)?.minute ?? -1);
  if (points.length === 0) {
    return <p className="text-sm text-chalk-2">{R.momentumWaiting}</p>;
  }
  const last = points.at(-1);
  const lastMinute = Math.max(REGULATION_MINUTES, last?.minute ?? 0);
  const maxV = Math.max(0.1, ...points.flatMap((p) => [p.home, p.away]));
  const x = scaleLinear()
    .domain([0, lastMinute])
    .range([M.left, W - M.right]);
  const y = scaleLinear()
    .domain([0, maxV])
    .range([H - M.bottom, M.top])
    .nice();
  const label = R.momentumLabel(names.home, names.away, last?.home ?? 0, last?.away ?? 0);
  // The line's level at the goal's minute: the latest point at or before it, else the baseline.
  const levelAt = (goal: MomentumGoal) => {
    const at = [...points].reverse().find((p) => p.minute <= goal.minute);
    return y(at ? at[goal.side] : 0);
  };
  const path = (key: 'home' | 'away', from = 0, to = points.length) =>
    points
      .slice(from, to)
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.minute)} ${y(p[key])}`)
      .join('');
  // The newest segment draws in; the points before it are already on the board.
  const drawNew = !reduced && points.length >= 2 && (last?.minute ?? -1) > baseline;
  const lines = [
    { key: 'home', color: seriesColor(0), dash: undefined },
    { key: 'away', color: seriesColor(1), dash: '6 3' },
  ] as const;
  return (
    <figure className="space-y-2">
      <svg role="img" aria-label={label} viewBox={`0 0 ${W} ${H}`} className="h-auto w-full">
        {drawNew && (
          <defs>
            {lines.map(({ key }) => (
              <mask
                key={key}
                id={`${maskId}-${key}`}
                maskUnits="userSpaceOnUse"
                x={0}
                y={0}
                width={W}
                height={H}
              >
                <path
                  d={path(key, 0, points.length - 1)}
                  fill="none"
                  stroke="#fff"
                  strokeWidth={8}
                />
                <m.path
                  key={`${key}-${last?.minute}`}
                  data-testid={`momentum-new-${key}`}
                  d={path(key, points.length - 2)}
                  fill="none"
                  stroke="#fff"
                  strokeWidth={8}
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: dur.base, ease: ease.chalk }}
                />
              </mask>
            ))}
          </defs>
        )}
        <g aria-hidden="true" fontSize={11} fill="var(--chalk-2)">
          {y.ticks(4).map((t) => (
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
          {lines.map(({ key, color, dash }) => (
            <path
              key={key}
              data-testid={`momentum-line-${key}`}
              d={path(key)}
              fill="none"
              stroke={color}
              strokeWidth={2}
              strokeDasharray={dash}
              mask={drawNew ? `url(#${maskId}-${key})` : undefined}
            />
          ))}
        </g>
        {goals.map((g, i) => {
          const text = R.momentumGoalTitle(g);
          return (
            <g key={`${g.side}-${g.minute}-${i}`} data-testid="momentum-goal" aria-hidden="true">
              <circle
                cx={x(Math.min(g.minute, lastMinute))}
                cy={levelAt(g)}
                r={6}
                fill="var(--slate)"
                stroke={seriesColor(g.side === 'home' ? 0 : 1)}
                strokeWidth={3}
              >
                <title>{text}</title>
              </circle>
            </g>
          );
        })}
      </svg>
      <figcaption className="space-y-1 text-sm text-chalk-2">
        <p className="flex flex-wrap gap-x-4">
          <span>
            <span aria-hidden="true" style={{ color: seriesColor(0) }}>
              ━
            </span>{' '}
            {names.home}
          </span>
          <span>
            <span aria-hidden="true" style={{ color: seriesColor(1) }}>
              ╍
            </span>{' '}
            {names.away}
          </span>
          {goals.length > 0 && (
            <span>
              <span aria-hidden="true" className="text-chalk">
                ◉
              </span>{' '}
              {R.momentumGoalLegend}
            </span>
          )}
        </p>
        <p>{R.momentumNote}</p>
      </figcaption>
      <div className="sr-only">
        <table>
          <caption>{label}</caption>
          <thead>
            <tr>
              <th scope="col">{strings.pitch.dataTable.minuteHeader}</th>
              <th scope="col">{names.home}</th>
              <th scope="col">{names.away}</th>
            </tr>
          </thead>
          <tbody>
            {points.map((p) => (
              <tr key={p.minute}>
                <td>{p.minute}</td>
                <td>{p.home.toFixed(2)}</td>
                <td>{p.away.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {goals.length > 0 && (
          <ul aria-label={R.momentumGoalsHeader}>
            {goals.map((g, i) => (
              <li
                key={i}
              >{`${g.side === 'home' ? names.home : names.away}: ${R.momentumGoalTitle(g)}`}</li>
            ))}
          </ul>
        )}
      </div>
    </figure>
  );
}
