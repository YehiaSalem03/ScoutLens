'use client';

/**
 * Waterfall: bars that each start where the previous one ended, so the eye can follow how an
 * expected figure becomes the actual one (the goal-difference bridge, PLAN section 9).
 *
 * Design position: the bridge must close exactly, so this component never recomputes anything.
 * It draws the `start`/`end` the API sent and the totals row as given; a row that is missing
 * either number is dropped rather than guessed. Accessibility follows the pitch library: the
 * drawing is a labelled image, each bar is a keyboard-focusable mark with a tooltip, the
 * direction is printed as a signed number above each bar (colour never carries it alone), and a
 * visually hidden table lists every step. Each bar whose label is a glossary term gets an (i)
 * button under it, so a plain-words definition is one tap away. The tooltip sits in the same
 * positioned box as the drawing, which is inside the scroller, and MarkTooltip keeps it within that
 * box's width, so it is never cut off at either edge.
 */
import { scaleBand, scaleLinear } from 'd3-scale';
import type { RefObject } from 'react';
import type { Card } from '@scoutlens/shared';
import { useAnimatedValues } from '@/components/motion/use-animated-values';
import { MarkTooltip, useMarks } from '@/components/pitch/marks';
import { TermInfo } from '@/components/ui/TermHint';
import { strings } from '@/lib/strings';
import { num, signed, str } from './read';

export interface WaterfallRow {
  key: string;
  label: string;
  value: number;
  kind: 'delta' | 'total';
  start: number;
  end: number;
}

/** Rows with a usable shape; anything else is dropped so one bad row cannot blank the card. */
export function parseWaterfall(card: Card): WaterfallRow[] {
  return card.rows.flatMap((r, i) => {
    const value = num(r.value);
    const start = num(r.start);
    const end = num(r.end);
    if (value === null || start === null || end === null) return [];
    return [
      {
        key: str(r.key, String(i)),
        label: str(r.label, `Step ${i + 1}`),
        value,
        kind: r.kind === 'total' ? 'total' : 'delta',
        start,
        end,
      },
    ];
  });
}

const WIDTH = 560;
const HEIGHT = 300;
const MARGIN = { top: 24, right: 12, bottom: 76, left: 12 };
const LABEL_LINE_CHARS = 14;
const LABEL_MAX_LINES = 3;
const BOX = { minX: 0, minY: 0, width: WIDTH, height: HEIGHT };

/** Breaks a label into at most three short lines, ending with an ellipsis when it still does not fit. */
export function wrapLabel(label: string): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of label.split(/\s+/)) {
    if (line && `${line} ${word}`.length > LABEL_LINE_CHARS) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  if (lines.length <= LABEL_MAX_LINES) return lines;
  const kept = lines.slice(0, LABEL_MAX_LINES);
  kept[LABEL_MAX_LINES - 1] = `${kept[LABEL_MAX_LINES - 1]}…`;
  return kept;
}

/** The glossary entry that explains a bridge step, by the step's key from the API. */
const STEP_TERMS: Readonly<Record<string, string>> = {
  xg_difference: 'xgd',
  finishing: 'finishing',
  goalkeeping_and_opposition_finishing: 'gk_opp_finishing',
  own_goals: 'own_goals',
};

/** Seconds each bar takes to build when the bridge draws itself. */
const BAR_SECONDS = 0.32;
const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

const LABEL_BASELINE = HEIGHT - MARGIN.bottom + 18;
const LABEL_LINE_GAP = 13;
/** Space between the last label line and its (i) button, in view-box units. */
const INFO_GAP = 4;

function fillFor(row: WaterfallRow): string {
  // Series hues, never status green or red: the total is the third series, a gain the second, a loss the first.
  if (row.kind === 'total') return 'var(--chart-3)';
  return row.value >= 0 ? 'var(--chart-2)' : 'var(--chart-1)';
}

export function Waterfall({ title, rows }: { title: string; rows: readonly WaterfallRow[] }) {
  const { tip, markProps, svgProps } = useMarks();
  // One progress value p from 0 to the row count: bar i is drawn by the fraction p - i. On the
  // server, in tests and with reduced motion it is the row count, so every bar is fully drawn.
  const { ref: drawRef, values } = useAnimatedValues([rows.length], {
    duration: rows.length * BAR_SECONDS,
  });
  const p = values[0] ?? rows.length;
  const total = rows.find((r) => r.kind === 'total') ?? rows[rows.length - 1];
  const extent = rows.flatMap((r) => [r.start, r.end, 0]);
  const lo = Math.min(...extent);
  const hi = Math.max(...extent);
  const pad = (hi - lo || 1) * 0.12;
  const y = scaleLinear()
    .domain([lo - pad, hi + pad])
    .range([HEIGHT - MARGIN.bottom, MARGIN.top]);
  const x = scaleBand<string>()
    .domain(rows.map((r) => r.key))
    .range([MARGIN.left, WIDTH - MARGIN.right])
    .padding(0.25);
  const label = strings.teams.waterfall.label(title, total?.end ?? 0);

  return (
    <figure className="space-y-2">
      <div className="w-full overflow-x-auto">
        {/* Capped at max-w-xl (a little over the 560 view box): the drawing never scales past about 1.03x, so labels stay at 14px or smaller and fill the box, which keeps the tooltip and (i) percentages exact. */}
        <div className="relative mx-auto min-w-[480px] max-w-xl">
          <svg
            role="img"
            aria-label={label}
            ref={drawRef as RefObject<SVGSVGElement>}
            viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
            className="h-auto w-full"
            {...svgProps}
          >
            <line
              x1={MARGIN.left}
              x2={WIDTH - MARGIN.right}
              y1={y(0)}
              y2={y(0)}
              stroke="var(--line-strong)"
            />
            {rows.map((r, i) => {
              const bx = x(r.key) ?? 0;
              const top = Math.min(y(r.start), y(r.end));
              const h = Math.max(1.5, Math.abs(y(r.start) - y(r.end)));
              // The bar grows from where the previous one ended (its own start edge) to its end.
              const f = clamp01(p - i);
              const drawn = r.start + (r.end - r.start) * f;
              const drawnTop = f >= 1 ? top : Math.min(y(r.start), y(drawn));
              const drawnH = f >= 1 ? h : Math.abs(y(r.start) - y(drawn));
              const next = rows[i + 1];
              const text = strings.teams.waterfall.point(
                r.label,
                r.value,
                r.end,
                r.kind === 'total',
              );
              const nextX = next ? x(next.key) : undefined;
              return (
                <g key={r.key}>
                  {next && nextX !== undefined && (
                    <line
                      x1={bx + x.bandwidth()}
                      x2={nextX}
                      y1={y(r.end)}
                      y2={y(r.end)}
                      stroke="var(--chalk-2)"
                      strokeDasharray="3 3"
                      opacity={clamp01(p - i - 0.7)}
                    />
                  )}
                  <rect
                    x={bx}
                    y={drawnTop}
                    width={x.bandwidth()}
                    height={drawnH}
                    opacity={f > 0 ? 1 : 0}
                    rx={2}
                    fill={fillFor(r)}
                    stroke={r.kind === 'total' ? 'var(--chalk)' : 'none'}
                    strokeWidth={1.5}
                    {...markProps(i, { x: bx + x.bandwidth() / 2, y: top }, text)}
                  />
                  <text
                    x={bx + x.bandwidth() / 2}
                    y={top - 6}
                    textAnchor="middle"
                    fontSize={13}
                    fill="var(--chalk)"
                    opacity={f}
                    className="tabular-nums"
                  >
                    {signed(r.value)}
                  </text>
                  <text textAnchor="middle" fontSize={12} fill="var(--chalk-2)">
                    {wrapLabel(r.label).map((line, li) => (
                      <tspan
                        key={li}
                        x={bx + x.bandwidth() / 2}
                        y={LABEL_BASELINE + li * LABEL_LINE_GAP}
                      >
                        {line}
                      </tspan>
                    ))}
                  </text>
                </g>
              );
            })}
          </svg>
          {rows.map((r) => {
            const term = STEP_TERMS[r.key];
            const bx = x(r.key);
            if (!term || bx === undefined) return null;
            const lines = wrapLabel(r.label).length;
            const top = LABEL_BASELINE + (lines - 1) * LABEL_LINE_GAP + INFO_GAP;
            return (
              <span
                key={r.key}
                data-testid="waterfall-info"
                className="absolute -translate-x-1/2"
                style={{
                  left: `${((bx + x.bandwidth() / 2) / WIDTH) * 100}%`,
                  top: `${(top / HEIGHT) * 100}%`,
                }}
              >
                <TermInfo term={term} />
              </span>
            );
          })}
          <MarkTooltip tip={tip} box={BOX} />
        </div>
      </div>
      <div className="sr-only">
        <table>
          <caption>{title}</caption>
          <thead>
            <tr>
              <th scope="col">{strings.teams.waterfall.colStep}</th>
              <th scope="col">{strings.teams.waterfall.colChange}</th>
              <th scope="col">{strings.teams.waterfall.colRunning}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                <th scope="row">{r.label}</th>
                <td>{signed(r.value)}</td>
                <td>{signed(r.end)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <figcaption className="text-sm text-chalk-2">{strings.teams.waterfall.tableNote}</figcaption>
    </figure>
  );
}

/** The card adapter used by the universal renderer. */
export function WaterfallCard({ card }: { card: Card }) {
  return <Waterfall title={card.title} rows={parseWaterfall(card)} />;
}
