'use client';

/**
 * Form trend visual. The API sends one series `{name, points: [{match_number, value, played,
 * minutes, ...}]}`, not the `data: number[]` shape of a generic line card, so the generic renderer
 * would draw nothing. A match the player missed stays on the axis as a gap (value null): joining
 * across it would make an injury look like consecutive form.
 */
import type { Card } from '@scoutlens/shared';
import { ChalkChart } from '@/components/cards/ChalkChart';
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

/** The API's window labels are written for the middle of a sentence ("last 5 matches"). */
const startOfLine = (label: string) => label.charAt(0).toUpperCase() + label.slice(1);

export function FormTrendVisual({ card }: { card: Card }) {
  const { name, points } = readTrend(card);
  const t = strings.profile.formTrend;
  return (
    <div className="space-y-3">
      {card.kpis.length > 0 && (
        <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
          {card.kpis.map((k) => (
            <div key={String(k.id)}>
              <dt className="text-sm text-chalk-2">{startOfLine(String(k.label))}</dt>
              <dd className="tabular-nums">
                {typeof k.value === 'number' ? t.value(k.value) : strings.profile.notAvailable}
                {typeof k.unit === 'string' ? ` ${k.unit}` : ''}
              </dd>
            </div>
          ))}
        </dl>
      )}
      <figure role="img" aria-label={`${card.title}. ${name}`}>
        <div aria-hidden="true">
          <ChalkChart
            kind="line"
            labels={points.map((p) => String(p.match))}
            series={[{ name, data: points.map((p) => p.value) }]}
            dotRadius={2}
            drawIn
            labelOf={(m) => `${t.axisLabel} ${m}`}
          />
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
