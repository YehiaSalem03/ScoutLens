'use client';

import { scaleLinear } from 'd3-scale';
import { seriesColor } from '@/lib/chart-theme';
import { strings } from '@/lib/strings';
import type { MomentumPoint } from './replay-model';

const W = 520;
const H = 200;
const M = { top: 12, right: 16, bottom: 28, left: 40 };
const REGULATION_MINUTES = 90;

/**
 * Rolling 5-minute xT per side, one point per match minute. Both lines share one axis (not a
 * mirrored one) so a team's own level reads directly; the hidden table has every point.
 */
export function MomentumChart({
  points,
  names,
}: {
  points: readonly MomentumPoint[];
  names: Record<'home' | 'away', string>;
}) {
  const R = strings.replay;
  if (points.length === 0) {
    return <p className="text-sm text-ink-muted">{R.momentumWaiting}</p>;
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
  const path = (key: 'home' | 'away') =>
    points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.minute)} ${y(p[key])}`).join('');
  return (
    <figure className="space-y-2">
      <svg role="img" aria-label={label} viewBox={`0 0 ${W} ${H}`} className="h-auto w-full">
        <g aria-hidden="true" fontSize={11} fill="var(--ink-muted)">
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
          <path d={path('home')} fill="none" stroke={seriesColor(0)} strokeWidth={2} />
          <path
            d={path('away')}
            fill="none"
            stroke={seriesColor(1)}
            strokeWidth={2}
            strokeDasharray="6 3"
          />
        </g>
      </svg>
      <figcaption className="space-y-1 text-xs text-ink-muted">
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
      </div>
    </figure>
  );
}
