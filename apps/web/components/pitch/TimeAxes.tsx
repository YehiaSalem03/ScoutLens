/** The value gridlines and minute labels of a chart over match time. */
import type { ScaleLinear } from 'd3-scale';

export function TimeAxes({
  x,
  y,
  yTicks,
  left,
  right,
  bottom,
}: {
  x: ScaleLinear<number, number>;
  y: ScaleLinear<number, number>;
  yTicks: number;
  /** Where the plot starts and ends, in viewBox units. */
  left: number;
  right: number;
  bottom: number;
}) {
  return (
    <>
      {y.ticks(yTicks).map((t) => (
        <g key={t}>
          <line
            x1={left}
            x2={right}
            y1={y(t)}
            y2={y(t)}
            stroke="var(--line)"
            strokeDasharray="3 3"
          />
          <text x={left - 6} y={y(t)} textAnchor="end" dominantBaseline="middle">
            {t}
          </text>
        </g>
      ))}
      {x.ticks(6).map((t) => (
        <text key={t} x={x(t)} y={bottom + 16} textAnchor="middle">
          {t}'
        </text>
      ))}
    </>
  );
}
