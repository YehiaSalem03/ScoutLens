'use client';

import { ChalkPath, linePath } from '@/components/motion/ChalkPath';
import { viewBoxFor, type Orientation } from '@/components/pitch/coords';
import { Pitch, usePitch } from '@/components/pitch/Pitch';
import type { Moment, MomentAction } from '@/lib/api';
import { dur } from '@/lib/motion';
import { strings } from '@/lib/strings';
import { hiddenSteps, nameOf, placeDiscs, stepSide } from './moments-model';

const M = strings.replay.moments;

export const SIDE_COLOR = { home: 'var(--magnet-red)', away: 'var(--magnet-blue)' } as const;
export const SHOT_COLOR = 'var(--handle, var(--magnet-yellow))';
const DISC_RADIUS = 2.4;
const MARK_RADIUS = 1.8;

/** How strongly a step is drawn: the current one in full, long-ago ones faint. */
function opacityOf(n: number, current: number | null, early: boolean): number {
  if (current === n) return 1;
  if (early) return 0.2;
  return current === null ? 1 : 0.35;
}

/** Solid for a pass, dashed for a carry, yellow for the shot. */
function ActionLine({
  action,
  color,
  draw,
}: {
  action: MomentAction;
  color: string;
  /** Chalk the line on: only the step just chosen. */
  draw: boolean;
}) {
  const { project } = usePitch();
  // An own goal has no line: its ring goes round the disc, wherever that was placed.
  if (action.kind === 'own_goal' || action.end_x === null || action.end_y === null) return null;
  const a = project(action.x, action.y);
  const b = project(action.end_x, action.end_y);
  const d = linePath(a.x, a.y, b.x, b.y);
  const shot = action.kind === 'shot';
  const carry = action.kind === 'carry';
  const stroke = shot ? SHOT_COLOR : color;
  const width = shot ? 1 : 0.7;
  // A dashed line cannot chalk itself on: the drawing effect uses the dash pattern.
  return draw && !carry ? (
    <ChalkPath d={d} stroke={stroke} strokeWidth={width} duration={dur.slow} />
  ) : (
    <path
      d={d}
      fill="none"
      stroke={stroke}
      strokeWidth={width}
      strokeLinecap="round"
      strokeDasharray={carry ? '1.8 1.4' : undefined}
    />
  );
}

function Positions({ moment }: { moment: Moment }) {
  const { project } = usePitch();
  const own = SIDE_COLOR[moment.side];
  const other = SIDE_COLOR[moment.side === 'home' ? 'away' : 'home'];
  return (
    <g data-testid="moment-positions">
      {(moment.positions ?? []).map((p, i) => {
        const at = project(p.x, p.y);
        const paint = p.teammate
          ? { fill: own, stroke: own, strokeWidth: 0.4 }
          : { fill: 'var(--slate-2)', stroke: other, strokeWidth: 0.7 };
        const title = <title>{M.positions.mark(nameOf(p.player), p.teammate, p.keeper)}</title>;
        return p.keeper ? (
          <rect
            key={i}
            data-keeper=""
            x={at.x - MARK_RADIUS}
            y={at.y - MARK_RADIUS}
            width={MARK_RADIUS * 2}
            height={MARK_RADIUS * 2}
            {...paint}
          >
            {title}
          </rect>
        ) : (
          <circle key={i} cx={at.x} cy={at.y} r={MARK_RADIUS} {...paint}>
            {title}
          </circle>
        );
      })}
    </g>
  );
}

function Move({
  moment,
  current,
  expanded,
}: {
  moment: Moment;
  current: number | null;
  expanded: boolean;
}) {
  const { project, orientation } = usePitch();
  const color = SIDE_COLOR[moment.side];
  const hidden = hiddenSteps(moment.steps.length);
  const early = (n: number) => !expanded && n <= hidden;
  const numbered = moment.steps.filter((s) => !early(s.n) && s.actions.length > 0);
  const box = viewBoxFor(orientation);
  const discs = placeDiscs(
    numbered.map((s) => project(s.actions[0]!.x, s.actions[0]!.y)),
    DISC_RADIUS * 2,
    box,
    DISC_RADIUS + 1,
  );
  return (
    <>
      {/* Under the lines: the marks by the goal would otherwise cover the shot. */}
      {current === moment.steps.length && <Positions moment={moment} />}
      {moment.steps.map((s) => (
        <g
          key={s.n}
          data-testid="moment-step"
          data-current={current === s.n ? '' : undefined}
          opacity={opacityOf(s.n, current, early(s.n))}
        >
          {s.actions.map((action) => (
            <ActionLine
              // A new key when the step is chosen, so its lines draw again.
              key={`${action.idx}-${current === s.n}`}
              action={action}
              color={color}
              draw={current === s.n}
            />
          ))}
        </g>
      ))}
      {numbered.map((s, i) => {
        const p = discs[i]!;
        return (
          <g
            key={s.n}
            data-testid="moment-disc"
            opacity={opacityOf(s.n, current, false)}
            textAnchor="middle"
          >
            {s.actions.some((a) => a.kind === 'own_goal') && (
              <circle
                data-testid="moment-own-goal"
                cx={p.x}
                cy={p.y}
                r={DISC_RADIUS + 1}
                fill="none"
                stroke={SHOT_COLOR}
              />
            )}
            {current === s.n && (
              <circle
                cx={p.x}
                cy={p.y}
                r={DISC_RADIUS + 0.9}
                fill="none"
                stroke="var(--chalk)"
                strokeWidth={0.6}
              />
            )}
            <circle cx={p.x} cy={p.y} r={DISC_RADIUS} fill={SIDE_COLOR[stepSide(moment, s)]} />
            <text
              x={p.x}
              y={p.y}
              dy="0.35em"
              fill="var(--magnet-ink)"
              fontSize={2.8}
              fontWeight={700}
            >
              {s.n}
            </text>
          </g>
        );
      })}
    </>
  );
}

/** One move on the pitch, attacking to the right, or upwards when vertical. */
export function MomentPitch({
  moment,
  current,
  expanded,
  label,
  orientation,
  className,
}: {
  moment: Moment;
  /** The step shown; null draws the whole move. */
  current: number | null;
  /** Earlier steps of a long move are numbered too. */
  expanded: boolean;
  label: string;
  orientation: Orientation;
  className: string;
}) {
  return (
    <Pitch label={label} orientation={orientation} className={className}>
      <Move moment={moment} current={current} expanded={expanded} />
    </Pitch>
  );
}
