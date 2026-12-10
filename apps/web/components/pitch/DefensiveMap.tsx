'use client';

import { seriesColor } from '@/lib/chart-theme';
import { strings } from '@/lib/strings';
import type { Orientation } from './coords';
import { useMarks } from './marks';
import { Pitch, usePitch } from './Pitch';
import { readDefensive, type DefensivePoint } from './parse';
import { SHAPE_GLYPH, ShapeMark, type Shape } from './shapes';

const MARK_RADIUS = 1.6;

/** Action type to shape and colour (the same pairing rule as the shot map). */
const KIND_STYLE: Record<string, { shape: Shape; color: string }> = {
  Duel: { shape: 'diamond', color: seriesColor(0) },
  Interception: { shape: 'cross', color: seriesColor(1) },
  Block: { shape: 'square', color: seriesColor(2) },
  Clearance: { shape: 'triangle', color: seriesColor(3) },
  'Ball Recovery': { shape: 'circle', color: seriesColor(4) },
};
const FALLBACK_STYLE = { shape: 'circle' as Shape, color: 'var(--ink-muted)' };

function Marks({
  points,
  markProps,
}: {
  points: DefensivePoint[];
  markProps: ReturnType<typeof useMarks>['markProps'];
}) {
  const { project } = usePitch();
  return (
    <g>
      {points.map((d, i) => {
        const p = project(d.x, d.y);
        const style = KIND_STYLE[d.kind] ?? FALLBACK_STYLE;
        const kindLabel =
          strings.pitch.defensiveKinds[d.kind as keyof typeof strings.pitch.defensiveKinds] ??
          d.kind;
        return (
          <ShapeMark
            key={d.id}
            shape={style.shape}
            cx={p.x}
            cy={p.y}
            r={MARK_RADIUS}
            fill={style.color}
            fillOpacity={0.85}
            stroke="var(--ink)"
            strokeWidth={0.25}
            className="outline-none focus-visible:stroke-[1]"
            {...markProps(
              i,
              p,
              strings.pitch.defensiveTooltip({
                minute: d.minute,
                kind: kindLabel,
                outcome: d.outcome,
              }),
            )}
          />
        );
      })}
    </g>
  );
}

export function DefensiveMap({
  rows,
  orientation = 'horizontal',
}: {
  rows: readonly Record<string, unknown>[];
  orientation?: Orientation;
}) {
  const points = readDefensive(rows);
  const { tip, markProps, svgProps } = useMarks();
  const d = strings.pitch.dataTable;
  const label = strings.pitch.defensiveMapLabel(points.length);
  return (
    <figure className="space-y-2">
      <Pitch label={label} orientation={orientation} tip={tip} svgProps={svgProps}>
        <Marks points={points} markProps={markProps} />
      </Pitch>
      <figcaption className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
        {Object.entries(KIND_STYLE).map(([kind, style]) => (
          <span key={kind}>
            <span aria-hidden="true" style={{ color: style.color }}>
              {SHAPE_GLYPH[style.shape]}
            </span>{' '}
            {strings.pitch.defensiveKinds[kind as keyof typeof strings.pitch.defensiveKinds]}
          </span>
        ))}
      </figcaption>
      <div className="sr-only">
        <table>
          <caption>{label}</caption>
          <thead>
            <tr>
              <th scope="col">{d.minute}</th>
              <th scope="col">{d.type}</th>
              <th scope="col">{d.outcome}</th>
            </tr>
          </thead>
          <tbody>
            {points.map((p) => (
              <tr key={p.id}>
                <td>{p.minute}</td>
                <td>{p.kind}</td>
                <td>{p.outcome ?? strings.profile.notAvailable}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
