'use client';

import { createContext, useContext, useMemo, type ReactNode, type SVGAttributes } from 'react';
import {
  PITCH_LENGTH,
  PITCH_WIDTH,
  toSvg,
  viewBoxAttr,
  viewBoxFor,
  type Crop,
  type Orientation,
  type Point,
  type ViewBox,
} from './coords';
import { cn } from '@/components/ui/cn';
import { MarkTooltip, type Tip } from './marks';

interface PitchContextValue {
  orientation: Orientation;
  project: (x: number, y: number) => Point;
}

const PitchContext = createContext<PitchContextValue>({
  orientation: 'horizontal',
  project: (x, y) => toSvg(x, y),
});

/** Marks read the projection from here so none of them rotates coordinates on its own. */
export function usePitch(): PitchContextValue {
  return useContext(PitchContext);
}

// Goal-area geometry in StatsBomb yards (penalty area 44 wide x 18 deep, six-yard box 20 x 6).
const PENALTY_DEPTH = 18;
const PENALTY_HALF_WIDTH = 22;
const SIX_YARD_DEPTH = 6;
const SIX_YARD_HALF_WIDTH = 10;
const PENALTY_SPOT = 12;
const CENTRE_CIRCLE_RADIUS = 10;
const GOAL_HALF_WIDTH = 4;

function rect(
  project: PitchContextValue['project'],
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): { x: number; y: number; width: number; height: number } {
  const a = project(x1, y1);
  const b = project(x2, y2);
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(b.x - a.x),
    height: Math.abs(b.y - a.y),
  };
}

function Markings({ project }: { project: PitchContextValue['project'] }) {
  const mid = PITCH_WIDTH / 2;
  const line = {
    fill: 'none',
    stroke: 'var(--ink-muted)',
    strokeWidth: 0.35,
    opacity: 0.8,
  } as const;
  const boxes = [
    rect(project, 0, mid - PENALTY_HALF_WIDTH, PENALTY_DEPTH, mid + PENALTY_HALF_WIDTH),
    rect(
      project,
      PITCH_LENGTH - PENALTY_DEPTH,
      mid - PENALTY_HALF_WIDTH,
      PITCH_LENGTH,
      mid + PENALTY_HALF_WIDTH,
    ),
    rect(project, 0, mid - SIX_YARD_HALF_WIDTH, SIX_YARD_DEPTH, mid + SIX_YARD_HALF_WIDTH),
    rect(
      project,
      PITCH_LENGTH - SIX_YARD_DEPTH,
      mid - SIX_YARD_HALF_WIDTH,
      PITCH_LENGTH,
      mid + SIX_YARD_HALF_WIDTH,
    ),
    // Goals sit just outside the line.
    rect(project, -2, mid - GOAL_HALF_WIDTH, 0, mid + GOAL_HALF_WIDTH),
    rect(project, PITCH_LENGTH, mid - GOAL_HALF_WIDTH, PITCH_LENGTH + 2, mid + GOAL_HALF_WIDTH),
  ];
  const centre = project(PITCH_LENGTH / 2, mid);
  const halfwayA = project(PITCH_LENGTH / 2, 0);
  const halfwayB = project(PITCH_LENGTH / 2, PITCH_WIDTH);
  const spots = [project(PENALTY_SPOT, mid), project(PITCH_LENGTH - PENALTY_SPOT, mid), centre];
  return (
    <g aria-hidden="true">
      <rect {...rect(project, 0, 0, PITCH_LENGTH, PITCH_WIDTH)} {...line} />
      <line x1={halfwayA.x} y1={halfwayA.y} x2={halfwayB.x} y2={halfwayB.y} {...line} />
      <circle cx={centre.x} cy={centre.y} r={CENTRE_CIRCLE_RADIUS} {...line} />
      {boxes.map((b, i) => (
        <rect key={i} {...b} {...line} />
      ))}
      {spots.map((s, i) => (
        <circle key={i} cx={s.x} cy={s.y} r={0.5} fill="var(--ink-muted)" />
      ))}
    </g>
  );
}

/**
 * The pitch: 120 x 80 StatsBomb frame (PLAN section 8), drawn once. Children are marks in SVG
 * user units; they get oriented coordinates from `usePitch().project`. `label` is the summary a
 * screen reader hears (mark counts and the headline fact), never a description of the colours.
 */
export function Pitch({
  label,
  orientation = 'horizontal',
  crop = 'full',
  tip = null,
  svgProps,
  className,
  svgClassName,
  children,
}: {
  label: string;
  orientation?: Orientation;
  crop?: Crop;
  tip?: Tip | null;
  svgProps?: Pick<SVGAttributes<SVGSVGElement>, 'onKeyDown'>;
  /** Replaces the default width cap of the wrapper. */
  className?: string;
  /** Replaces the default raised-surface fill of the drawing. */
  svgClassName?: string;
  children?: ReactNode;
}) {
  const box: ViewBox = viewBoxFor(orientation, crop);
  const value = useMemo<PitchContextValue>(
    () => ({ orientation, project: (x, y) => toSvg(x, y, orientation) }),
    [orientation],
  );
  return (
    <div
      className={cn(
        'relative mx-auto w-full',
        className ?? (crop === 'full' ? 'max-w-2xl' : 'max-w-md'),
      )}
    >
      <svg
        role="img"
        aria-label={label}
        viewBox={viewBoxAttr(box)}
        className={cn('h-auto w-full', svgClassName ?? 'rounded-ctl bg-slate-2')}
        {...svgProps}
      >
        <PitchContext.Provider value={value}>
          <Markings project={value.project} />
          {children}
        </PitchContext.Provider>
      </svg>
      <MarkTooltip tip={tip} box={box} />
    </div>
  );
}
