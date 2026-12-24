/**
 * The waterfall for a box too narrow for side-by-side bars: the same steps turned on their side,
 * one row each, so a phone reads it without scrolling sideways. A row is the step's label and
 * signed value, with its bar under them on a scale all rows share.
 */
import { scaleLinear } from 'd3-scale';
import { MarkTooltip, type MarkProps, type Tip, type useMarks } from '@/components/pitch/marks';
import { TermInfo } from '@/components/ui/TermHint';
import { strings } from '@/lib/strings';
import { signed } from './read';
import type { WaterfallRow } from './Waterfall';

/** The glossary entry that explains a bridge step, by the step's key from the API. */
export const STEP_TERMS: Readonly<Record<string, string>> = {
  xg_difference: 'xgd',
  finishing: 'finishing',
  goalkeeping_and_opposition_finishing: 'gk_opp_finishing',
  own_goals: 'own_goals',
};

export const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

export function fillFor(row: WaterfallRow): string {
  // Series hues, never status green or red: the total is the third series, a gain the second, a loss the first.
  if (row.kind === 'total') return 'var(--chart-3)';
  return row.value >= 0 ? 'var(--chart-2)' : 'var(--chart-1)';
}

const WIDTH = 320;
const ROW = 50;
/** Kept free at the end of a label line for the (i) button, 24px wide, so values line up. */
const INFO_COL = 24;
const FONT = 14;
const LABEL_BASELINE = 17;
const BAR_TOP = 26;
const BAR_HEIGHT = 16;

export function WaterfallNarrow({
  boxWidth,
  label,
  rows,
  progress,
  tip,
  markProps,
  svgProps,
}: {
  /** Measured width of the box in px. */
  boxWidth: number;
  label: string;
  rows: readonly WaterfallRow[];
  /** From 0 to the row count: row i is drawn by the fraction progress - i. */
  progress: number;
  tip: Tip | null;
  markProps: (index: number, anchor: { x: number; y: number }, text: string) => MarkProps;
  svgProps: ReturnType<typeof useMarks>['svgProps'];
}) {
  // Under 320px a unit is a pixel, so the text never renders below its 14px.
  const width = Math.min(WIDTH, boxWidth);
  const height = rows.length * ROW;
  const extent = rows.flatMap((r) => [r.start, r.end, 0]);
  const lo = Math.min(...extent);
  const hi = Math.max(...extent);
  const pad = (hi - lo || 1) * 0.12;
  const x = scaleLinear()
    .domain([lo - pad, hi + pad])
    .range([0, width]);

  return (
    <div className="relative mx-auto max-w-sm">
      <svg
        role="img"
        aria-label={label}
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full"
        {...svgProps}
      >
        {rows.map((r, i) => {
          const top = i * ROW;
          const f = clamp01(progress - i);
          const drawn = r.start + (r.end - r.start) * f;
          const barX = Math.min(x(r.start), x(drawn));
          const barW = Math.abs(x(drawn) - x(r.start));
          const fullX = Math.min(x(r.start), x(r.end));
          const fullW = Math.max(1.5, Math.abs(x(r.end) - x(r.start)));
          const text = strings.teams.waterfall.point(r.label, r.value, r.end, r.kind === 'total');
          return (
            <g key={r.key}>
              <line
                x1={x(0)}
                x2={x(0)}
                y1={top + BAR_TOP - 3}
                y2={top + BAR_TOP + BAR_HEIGHT + 3}
                stroke="var(--line-strong)"
              />
              {i < rows.length - 1 && (
                // In two pieces, so it never crosses the next row's label.
                <path
                  d={`M${x(r.end)} ${top + BAR_TOP + BAR_HEIGHT}v10 M${x(r.end)} ${top + ROW + BAR_TOP - 4}v4`}
                  stroke="var(--chalk-2)"
                  strokeDasharray="3 3"
                  opacity={clamp01(progress - i - 0.7)}
                />
              )}
              <rect
                x={f >= 1 ? fullX : barX}
                y={top + BAR_TOP}
                width={f >= 1 ? fullW : barW}
                height={BAR_HEIGHT}
                opacity={f > 0 ? 1 : 0}
                rx={2}
                fill={fillFor(r)}
                stroke={r.kind === 'total' ? 'var(--chalk)' : 'none'}
                strokeWidth={1.5}
                {...markProps(i, { x: fullX + fullW / 2, y: top + BAR_TOP }, text)}
              />
              <text x={0} y={top + LABEL_BASELINE} fontSize={FONT} fill="var(--chalk-2)">
                {r.label}
              </text>
              <text
                x={width - INFO_COL - 4}
                y={top + LABEL_BASELINE}
                textAnchor="end"
                fontSize={FONT}
                fill="var(--chalk)"
                opacity={f}
                className="tabular-nums"
              >
                {signed(r.value)}
              </text>
            </g>
          );
        })}
      </svg>
      {rows.map((r, i) => {
        const term = STEP_TERMS[r.key];
        if (!term) return null;
        return (
          <span
            key={r.key}
            data-testid="waterfall-info"
            className="absolute right-0 flex -translate-y-1/2"
            style={{ top: `${((i * ROW + LABEL_BASELINE - 5) / height) * 100}%` }}
          >
            <TermInfo term={term} />
          </span>
        );
      })}
      <MarkTooltip tip={tip} box={{ minX: 0, minY: 0, width, height }} />
    </div>
  );
}
