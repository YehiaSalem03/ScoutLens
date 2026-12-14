'use client';

/**
 * The bar and line card renderers, drawn with ChalkChart. They live apart from visuals.tsx so
 * CardVisual can load them on demand.
 *
 * - `bar`  labels + series `[{name, data: number[]}]` (grouped bars, <= 6 series)
 * - `line` labels + series `[{name, data: (number | null)[]}]`; null is a gap, not zero
 *
 * Accessibility rule: the drawing is `aria-hidden` and a visually hidden table carries the same
 * numbers, so a screen reader gets data and a sighted user gets the picture.
 */
import type { Card } from '@scoutlens/shared';
import { ChalkChart, type ChalkSeries } from './ChalkChart';

type Series = ChalkSeries;

/** Narrow the loose `series` records; anything malformed is dropped rather than crashing the card. */
function readSeries(card: Card): Series[] {
  return card.series.flatMap((s) =>
    typeof s.name === 'string' && Array.isArray(s.data)
      ? [{ name: s.name, data: s.data.map((v) => (typeof v === 'number' ? v : null)) }]
      : [],
  );
}

function ScreenReaderTable({ card, series }: { card: Card; series: Series[] }) {
  return (
    <div className="sr-only">
      <table>
        <caption>{card.title}</caption>
        <thead>
          <tr>
            <th scope="col" />
            {series.map((s) => (
              <th key={s.name} scope="col">
                {s.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {card.labels.map((label, i) => (
            <tr key={`${label}-${i}`}>
              <th scope="row">{label}</th>
              {series.map((s) => (
                <td key={s.name}>{s.data[i] ?? 'n/a'}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Visual({ card, kind }: { card: Card; kind: 'bar' | 'line' }) {
  const series = readSeries(card);
  return (
    <figure role="img" aria-label={`${card.title}. ${card.subtitle}`.trim()}>
      <div aria-hidden="true">
        <ChalkChart kind={kind} labels={card.labels} series={series} />
      </div>
      <ScreenReaderTable card={card} series={series} />
    </figure>
  );
}

export const BarVisual = ({ card }: { card: Card }) => <Visual card={card} kind="bar" />;
export const LineVisual = ({ card }: { card: Card }) => <Visual card={card} kind="line" />;

// The profile's form trend draws with the same chart; it is re-exported here so every lazy chart
// import points at this one module.
export { FormTrendVisual } from '@/components/profile/FormTrend';
