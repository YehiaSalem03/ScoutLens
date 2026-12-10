'use client';

import { useId, useState } from 'react';
import { strings } from '@/lib/strings';
import type { Orientation } from './coords';
import { useMarks } from './marks';
import { Pitch, usePitch } from './Pitch';
import { readPasses, type PassPoint } from './parse';

const LINE_WIDTH = { progressive: 0.9, normal: 0.45 } as const;
/** Invisible wider stroke so a thin pass line is still easy to hover. */
const HIT_WIDTH = 3;

/** Line style is the encoding: progressive = solid + thick, incomplete = dashed (not colour alone). */
function lineStyle(p: PassPoint) {
  if (p.progressive)
    return {
      stroke: 'var(--positive)',
      width: LINE_WIDTH.progressive,
      dash: undefined,
      opacity: 1,
    };
  if (!p.complete)
    return { stroke: 'var(--negative)', width: LINE_WIDTH.normal, dash: '1.2 0.9', opacity: 0.8 };
  return { stroke: 'var(--chart-1)', width: LINE_WIDTH.normal, dash: undefined, opacity: 0.55 };
}

function Marks({
  passes,
  markerId,
  markProps,
}: {
  passes: PassPoint[];
  markerId: string;
  markProps: ReturnType<typeof useMarks>['markProps'];
}) {
  const { project } = usePitch();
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
              strokeDasharray={s.dash}
              strokeOpacity={s.opacity}
              markerEnd={`url(#${markerId})`}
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
      <Pitch label={label} orientation={orientation} tip={tip} svgProps={svgProps}>
        <Marks passes={passes} markerId={markerId} markProps={markProps} />
      </Pitch>
      <figcaption className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
        <span style={{ color: 'var(--positive)' }}>━ {strings.pitch.legendPasses.progressive}</span>
        <span style={{ color: 'var(--chart-1)' }}>─ {strings.pitch.legendPasses.complete}</span>
        <span style={{ color: 'var(--negative)' }}>╌ {strings.pitch.legendPasses.incomplete}</span>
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
