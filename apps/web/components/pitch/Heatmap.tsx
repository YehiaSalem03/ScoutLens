'use client';

import { scaleSqrt } from 'd3-scale';
import { strings } from '@/lib/strings';
import { binRect, type Orientation } from './coords';
import { useMarks } from './marks';
import { Pitch } from './Pitch';
import { DEFAULT_HEAT_GRID, readBins, type HeatBin, type HeatGrid } from './parse';

/** Opacity range of the single hue: the emptiest drawn cell stays visible, the busiest never fully hides the lines. */
const MIN_OPACITY = 0.1;
const MAX_OPACITY = 0.95;

function Cells({
  bins,
  grid,
  orientation,
  markProps,
}: {
  bins: HeatBin[];
  grid: HeatGrid;
  orientation: Orientation;
  markProps: ReturnType<typeof useMarks>['markProps'];
}) {
  const max = Math.max(1, ...bins.map((b) => b.touches));
  // Square root: touches are heavily skewed toward a few cells, and a linear scale would leave the rest invisible.
  const opacity = scaleSqrt().domain([0, max]).range([MIN_OPACITY, MAX_OPACITY]);
  return (
    <g>
      {bins.map((b, i) => {
        const r = binRect(b.bx, b.by, grid, orientation);
        const anchor = { x: r.x + r.width / 2, y: r.y };
        return (
          <rect
            key={`${b.bx}-${b.by}`}
            {...r}
            fill="var(--chart-1)"
            fillOpacity={opacity(b.touches)}
            className="outline-none focus-visible:stroke-[0.8]"
            stroke="var(--chalk)"
            strokeWidth={0}
            {...markProps(i, anchor, strings.pitch.binTooltip(b.touches))}
          />
        );
      })}
    </g>
  );
}

/** Touch heatmap on the API bin grid (24 x 16 by default); the hue is fixed and only opacity encodes the count. */
export function Heatmap({
  rows,
  grid = DEFAULT_HEAT_GRID,
  orientation = 'horizontal',
}: {
  rows: readonly Record<string, unknown>[];
  grid?: HeatGrid;
  orientation?: Orientation;
}) {
  const bins = readBins(rows, grid);
  const { tip, markProps, svgProps } = useMarks();
  const touches = bins.reduce((s, b) => s + b.touches, 0);
  const label = strings.pitch.heatmapLabel(touches);
  const d = strings.pitch.dataTable;
  return (
    <figure className="space-y-2">
      <Pitch label={label} orientation={orientation} tip={tip} svgProps={svgProps}>
        <Cells bins={bins} grid={grid} orientation={orientation} markProps={markProps} />
      </Pitch>
      <figcaption className="text-sm text-chalk-2">
        {strings.pitch.heatmapNote} {strings.pitch.attackDirection}: →
      </figcaption>
      <div className="sr-only">
        <table>
          <caption>{label}</caption>
          <thead>
            <tr>
              <th scope="col">{d.cell}</th>
              <th scope="col">{d.touches}</th>
            </tr>
          </thead>
          <tbody>
            {bins.map((b) => (
              <tr key={`${b.bx}-${b.by}`}>
                <td>{`${b.bx + 1}, ${b.by + 1}`}</td>
                <td>{b.touches}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
