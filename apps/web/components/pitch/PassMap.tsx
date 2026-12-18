'use client';

import { useId, useState } from 'react';
import { useAnimatedValues } from '@/components/motion/use-animated-values';
import { strings } from '@/lib/strings';
import type { Orientation } from './coords';
import { useMarks } from './marks';
import { Pitch, usePitch } from './Pitch';
import { readPasses, type PassPoint } from './parse';

const LINE_WIDTH = { progressive: 0.9, normal: 0.45 } as const;
/** Invisible wider stroke so a thin pass line is still easy to hover. */
const HIT_WIDTH = 3;
/** At most this many passes are chalked in one after the other; any past that are there from the start. */
export const MAX_DRAWN = 150;
/** Seconds the whole sequence of passes takes. */
const DRAW_SECONDS = 1.4;
// Shares of that time (0 to 1): the last animated pass starts at SEQUENCE_SPAN, each takes DRAW_SPAN.
const SEQUENCE_SPAN = 0.7;
const DRAW_SPAN = 0.3;

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

/** Line style is the encoding: progressive = solid + thick, incomplete = dashed (not colour alone). */
function lineStyle(p: PassPoint) {
  if (p.progressive)
    return {
      stroke: 'var(--success)',
      width: LINE_WIDTH.progressive,
      dash: undefined,
      opacity: 1,
    };
  if (!p.complete)
    return { stroke: 'var(--danger)', width: LINE_WIDTH.normal, dash: '1.2 0.9', opacity: 0.8 };
  return { stroke: 'var(--chart-1)', width: LINE_WIDTH.normal, dash: undefined, opacity: 0.55 };
}

function Marks({
  passes,
  markerId,
  markProps,
  progress,
}: {
  passes: PassPoint[];
  markerId: string;
  markProps: ReturnType<typeof useMarks>['markProps'];
  /** The sequence, 0 (nothing drawn) to 1 (every pass drawn, the resting state). */
  progress: number;
}) {
  const { project } = usePitch();
  const drawn = Math.min(passes.length, MAX_DRAWN);
  return (
    <g>
      <defs>
        <marker
          id={markerId}
          viewBox="0 0 6 6"
          refX="5"
          refY="3"
          markerWidth="3.2"
          markerHeight="3.2"
          orient="auto-start-reverse"
        >
          <path d="M0 0L6 3L0 6Z" fill="context-stroke" />
        </marker>
      </defs>
      {passes.map((p, i) => {
        const a = project(p.x, p.y);
        const b = project(p.endX, p.endY);
        const s = lineStyle(p);
        // How much of this pass is chalked so far; 1 is the resting line, exactly as it always was.
        const start = drawn > 1 ? (i / (drawn - 1)) * SEQUENCE_SPAN : 0;
        const frac = i < MAX_DRAWN ? clamp01((progress - start) / DRAW_SPAN) : 1;
        // A dashed line cannot also be drawn by dash, so an incomplete pass fades in instead.
        const drawing = frac < 1 && s.dash === undefined;
        const text = strings.pitch.passTooltip({
          minute: p.minute,
          outcome: p.outcome,
          progressive: p.progressive,
          xt: p.xt,
        });
        return (
          <g key={p.id} className="outline-none" {...markProps(i, b, text)}>
            <line
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              stroke={s.stroke}
              strokeWidth={s.width}
              {...(s.dash !== undefined ? { strokeDasharray: s.dash } : {})}
              strokeOpacity={s.dash === undefined ? s.opacity : s.opacity * frac}
              markerEnd={frac >= 1 ? `url(#${markerId})` : undefined}
              {...(drawing
                ? { pathLength: 1, strokeDasharray: '1 1', strokeDashoffset: 1 - frac }
                : {})}
            />
            <line
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              stroke="transparent"
              strokeWidth={HIT_WIDTH}
            />
          </g>
        );
      })}
    </g>
  );
}

export function PassMap({
  rows,
  orientation = 'horizontal',
}: {
  rows: readonly Record<string, unknown>[];
  orientation?: Orientation;
}) {
  const all = readPasses(rows);
  const [progressiveOnly, setProgressiveOnly] = useState(false);
  const passes = progressiveOnly ? all.filter((p) => p.progressive) : all;
  const { tip, markProps, svgProps } = useMarks();
  // The passes are chalked in once the map is on screen; the final drawing is the resting state.
  const { ref: drawRef, values } = useAnimatedValues([1], { duration: DRAW_SECONDS });
  const progress = values[0] ?? 1;
  const markerId = `pass-arrow-${useId().replace(/:/g, '')}`;
  const progressiveCount = all.filter((p) => p.progressive).length;
  const label = strings.pitch.passMapLabel(
    passes.length,
    passes.filter((p) => p.progressive).length,
  );
  const d = strings.pitch.dataTable;
  return (
    <figure className="space-y-2">
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={progressiveOnly}
          onChange={(e) => setProgressiveOnly(e.target.checked)}
        />
        {strings.pitch.progressiveOnly} ({progressiveCount})
      </label>
      <div ref={drawRef as React.RefObject<HTMLDivElement>}>
        <Pitch label={label} orientation={orientation} tip={tip} svgProps={svgProps}>
          <Marks passes={passes} markerId={markerId} markProps={markProps} progress={progress} />
        </Pitch>
      </div>
      <figcaption className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-chalk-2">
        <span style={{ color: 'var(--success)' }}>━ {strings.pitch.legendPasses.progressive}</span>
        <span style={{ color: 'var(--chart-1)' }}>─ {strings.pitch.legendPasses.complete}</span>
        <span style={{ color: 'var(--danger)' }}>╌ {strings.pitch.legendPasses.incomplete}</span>
        <span>{strings.pitch.attackDirection}: →</span>
      </figcaption>
      <div className="sr-only">
        <table>
          <caption>{label}</caption>
          <thead>
            <tr>
              <th scope="col">{d.minute}</th>
              <th scope="col">{d.outcome}</th>
              <th scope="col">{d.progressive}</th>
            </tr>
          </thead>
          <tbody>
            {passes.map((p) => (
              <tr key={p.id}>
                <td>{p.minute}</td>
                <td>{p.outcome}</td>
                <td>{p.progressive ? 'Yes' : 'No'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
