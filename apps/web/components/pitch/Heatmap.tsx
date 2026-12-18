'use client';

import { scaleSqrt } from 'd3-scale';
import { useAnimatedValues } from '@/components/motion/use-animated-values';
import { strings } from '@/lib/strings';
import { binRect, type Orientation } from './coords';
import { useMarks } from './marks';
import { Pitch } from './Pitch';
import { DEFAULT_HEAT_GRID, readBins, type HeatBin, type HeatGrid } from './parse';

/** Opacity range of the single hue: the emptiest drawn cell stays visible, the busiest never fully hides the lines. */
const MIN_OPACITY = 0.1;
const MAX_OPACITY = 0.95;
/** Seconds the whole fade takes, from the centre cell to the corners. */
const FADE_SECONDS = 0.8;
// Shares of that time (0 to 1): the farthest cell starts at RIPPLE_SPAN, each cell takes FADE_SPAN.
const RIPPLE_SPAN = 0.6;
const FADE_SPAN = 0.4;

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

function Cells({
  bins,
  grid,
  orientation,
  markProps,
  progress,
}: {
  bins: HeatBin[];
  grid: HeatGrid;
  orientation: Orientation;
  markProps: ReturnType<typeof useMarks>['markProps'];
  /** The fade, 0 (no cell shown) to 1 (every cell at its own opacity, the resting state). */
  progress: number;
}) {
  const max = Math.max(1, ...bins.map((b) => b.touches));
  // Square root: touches are heavily skewed toward a few cells, and a linear scale would leave the rest invisible.
  const opacity = scaleSqrt().domain([0, max]).range([MIN_OPACITY, MAX_OPACITY]);
  return (
    <g>
      {bins.map((b, i) => {
        const r = binRect(b.bx, b.by, grid, orientation);
        // Cells fade in from the pitch centre outward: 0 at the centre, 1 at a corner.
        const away =
          Math.hypot((b.bx + 0.5) / grid.cols - 0.5, (b.by + 0.5) / grid.rows - 0.5) / Math.SQRT1_2;
        const fade = clamp01((progress - away * RIPPLE_SPAN) / FADE_SPAN);
        const anchor = { x: r.x + r.width / 2, y: r.y };
        return (
          <rect
            key={`${b.bx}-${b.by}`}
            {...r}
            fill="var(--chart-1)"
            fillOpacity={opacity(b.touches) * fade}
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
  // Cells fade in once the map is on screen; the finished heatmap is the resting state.
  const { ref: fadeRef, values } = useAnimatedValues([1], { duration: FADE_SECONDS });
  const progress = values[0] ?? 1;
  const touches = bins.reduce((s, b) => s + b.touches, 0);
  const label = strings.pitch.heatmapLabel(touches);
  const d = strings.pitch.dataTable;
  return (
    <figure className="space-y-2">
      <div ref={fadeRef as React.RefObject<HTMLDivElement>}>
        <Pitch label={label} orientation={orientation} tip={tip} svgProps={svgProps}>
          <Cells
            bins={bins}
            grid={grid}
            orientation={orientation}
            markProps={markProps}
            progress={progress}
          />
        </Pitch>
      </div>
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
