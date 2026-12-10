'use client';

/**
 * Form trend visual. The API sends one series `{name, points: [{match_number, value, played,
 * minutes, ...}]}`, not the `data: number[]` shape of a generic line card, so the generic renderer
 * would draw nothing. A match the player missed stays on the axis as a gap (value null): joining
 * across it would make an injury look like consecutive form.
 */
import type { Card } from '@scoutlens/shared';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CHART_NEUTRAL, seriesColor } from '@/lib/chart-theme';
import { strings } from '@/lib/strings';

interface TrendPoint {
  match: number;
  value: number | null;
  played: boolean;
}

export function readTrend(card: Card): { name: string; points: TrendPoint[] } {
  const s = card.series[0];
  const raw = s && Array.isArray(s.points) ? (s.points as Record<string, unknown>[]) : [];
  return {
    name: typeof s?.name === 'string' ? s.name : card.title,
    points: raw.flatMap((p) =>
      typeof p.match_number === 'number'
        ? [
            {
              match: p.match_number,
              value: typeof p.value === 'number' ? p.value : null,
              played: p.played === true,
            },
          ]
        : [],
    ),
  };
}

const INITIAL_SIZE = { width: 520, height: 240 } as const;

export function FormTrendVisual({ card }: { card: Card }) {
  const { name, points } = readTrend(card);
  const t = strings.profile.formTrend;
  return (
    <div className="space-y-3">
      {card.kpis.length > 0 && (
        <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
          {card.kpis.map((k) => (
            <div key={String(k.id)}>
              <dt className="text-xs text-ink-muted">{String(k.label)}</dt>
              <dd className="tabular-nums">
                {typeof k.value === 'number' ? t.value(k.value) : strings.profile.notAvailable}
                {typeof k.unit === 'string' ? ` ${k.unit}` : ''}
              </dd>
            </div>
          ))}
        </dl>
      )}
      <figure role="img" aria-label={`${card.title}. ${name}`}>
        <div aria-hidden="true" className="h-60">
          <ResponsiveContainer width="100%" height="100%" initialDimension={INITIAL_SIZE}>
            <LineChart data={points} accessibilityLayer={false}>
              <CartesianGrid stroke={CHART_NEUTRAL.grid} strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="match" stroke={CHART_NEUTRAL.axis} fontSize={12} />
              <YAxis stroke={CHART_NEUTRAL.axis} fontSize={12} />
              <Tooltip
                contentStyle={{ background: CHART_NEUTRAL.surface, border: 'none' }}
                labelFormatter={(m) => `${t.axisLabel} ${String(m)}`}
              />
              <Line
                dataKey="value"
                name={name}
                stroke={seriesColor(0)}
                strokeWidth={2}
                dot={{ r: 2 }}
                connectNulls={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <div className="sr-only">
          <table>
            <caption>{`${card.title}: ${name}`}</caption>
            <thead>
              <tr>
                <th scope="col">{t.axisLabel}</th>
                <th scope="col">{name}</th>
              </tr>
            </thead>
            <tbody>
              {points.map((p) => (
                <tr key={p.match}>
                  <th scope="row">{p.match}</th>
                  <td>{t.pointLabel(p.match, p.value, p.played)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </figure>
    </div>
  );
}
