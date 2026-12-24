'use client';

import { strings } from '@/lib/strings';
import { CHART_NEUTRAL, seriesColor } from '@/lib/chart-theme';
import type { Crop, Orientation } from './coords';
import { useMarks } from './marks';
import { Pitch, usePitch } from './Pitch';
import { readShots, type ShotClass, type ShotPoint } from './parse';
import { SHAPE_GLYPH, ShapeMark, type Shape } from './shapes';

/** Radius in yards for xG = 1: the biggest chance on the map is about the size of the penalty spot circle. */
const RADIUS_AT_ONE_XG = 4;
/** Floor so a 0.01 xG shot is still a visible, hoverable mark. */
const MIN_RADIUS = 0.9;

/** Outcome to shape and colour. The pair is the encoding; neither is read alone. */
export const SHOT_STYLE: Record<ShotClass, { shape: Shape; color: string }> = {
  goal: { shape: 'diamond', color: seriesColor(0) },
  on_target: { shape: 'square', color: seriesColor(1) },
  blocked: { shape: 'triangle', color: seriesColor(2) },
  off_target: { shape: 'circle', color: CHART_NEUTRAL.axis },
};

export function shotRadius(xg: number | null): number {
  return Math.max(MIN_RADIUS, Math.sqrt(Math.max(0, xg ?? 0)) * RADIUS_AT_ONE_XG);
}

function Marks({
  shots,
  markProps,
}: {
  shots: ShotPoint[];
  markProps: ReturnType<typeof useMarks>['markProps'];
}) {
  const { project } = usePitch();
  // Small xG on top: draw the big chances first so a tap target is never buried under a bigger mark.
  const ordered = shots.map((s, i) => ({ s, i })).sort((a, b) => (b.s.xg ?? 0) - (a.s.xg ?? 0));
  return (
    <g>
      {ordered.map(({ s, i }) => {
        const p = project(s.x, s.y);
        const style = SHOT_STYLE[s.cls];
        const extra = `${s.penalty ? ' (penalty)' : ''}${s.bodyPart ? `, ${s.bodyPart.toLowerCase()}` : ''}`;
        const text = strings.pitch.shotTooltip({
          minute: s.minute,
          xg: s.xg,
          outcome: s.outcome,
          extra,
          xgot: s.xgot,
          reasons: s.reasons,
        });
        return (
          <ShapeMark
            key={s.id}
            shape={style.shape}
            cx={p.x}
            cy={p.y}
            r={shotRadius(s.xg)}
            fill={style.color}
            fillOpacity={0.85}
            stroke={CHART_NEUTRAL.ink}
            strokeWidth={s.penalty ? 0.7 : 0.3}
            className="outline-none focus-visible:stroke-[1.2]"
            {...markProps(i, p, text)}
          />
        );
      })}
    </g>
  );
}

/**
 * Shot map. Radius is proportional to the square root of xG, so AREA tracks chance quality.
 * The hidden table carries every shot for screen readers.
 */
export function ShotMap({
  rows,
  orientation = 'horizontal',
  crop = 'attacking',
  keyClasses = Object.keys(SHOT_STYLE) as ShotClass[],
}: {
  rows: readonly Record<string, unknown>[];
  orientation?: Orientation;
  crop?: Crop;
  /** The outcomes the key lists, for a map that can only hold some of them. */
  keyClasses?: readonly ShotClass[];
}) {
  const shots = readShots(rows);
  const { tip, markProps, svgProps } = useMarks();
  const goals = shots.filter((s) => s.cls === 'goal').length;
  const xg = shots.reduce((sum, s) => sum + (s.xg ?? 0), 0);
  const d = strings.pitch.dataTable;
  return (
    <figure className="space-y-2">
      <Pitch
        label={strings.pitch.shotMapLabel(shots.length, goals, xg)}
        orientation={orientation}
        crop={crop}
        tip={tip}
        svgProps={svgProps}
      >
        <Marks shots={shots} markProps={markProps} />
      </Pitch>
      <figcaption className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-chalk-2">
        {keyClasses.map((cls) => (
          <span key={cls}>
            <span aria-hidden="true" style={{ color: SHOT_STYLE[cls].color }}>
              {SHAPE_GLYPH[SHOT_STYLE[cls].shape]}
            </span>{' '}
            {strings.pitch.legendShots[cls]}
          </span>
        ))}
        <span>{strings.pitch.sizeNote}</span>
      </figcaption>
      <div className="sr-only">
        <table>
          <caption>{strings.pitch.shotMapLabel(shots.length, goals, xg)}</caption>
          <thead>
            <tr>
              <th scope="col">{d.minute}</th>
              <th scope="col">{d.outcome}</th>
              <th scope="col">{d.xg}</th>
            </tr>
          </thead>
          <tbody>
            {shots.map((s) => (
              <tr key={s.id}>
                <td>{s.minute}</td>
                <td>{s.outcome}</td>
                <td>{s.xg === null ? strings.profile.notAvailable : s.xg.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
