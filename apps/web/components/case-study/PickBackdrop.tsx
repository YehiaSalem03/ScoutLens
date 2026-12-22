/**
 * The pick board behind its magnets: a lane per position and the yellow hit line, server drawn in
 * the same units as the magnets' places. Decorative; the buttons over it carry the content.
 */
import { cn } from '@/components/ui/cn';
import { positionLabel } from '@/lib/format';
import type { PickBoard } from './geometry';

function Backdrop({ board, flat }: { board: PickBoard; flat: boolean }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox={`0 0 ${board.width} ${board.height}`}
      className={cn('absolute inset-0 h-full w-full', flat ? 'hidden lg:block' : 'lg:hidden')}
    >
      {board.lanes.map((lane, i) => (
        <g key={lane.position_group}>
          <rect
            x={lane.x}
            y={lane.y}
            width={lane.width}
            height={lane.height}
            fill={i % 2 ? 'var(--slate)' : 'var(--slate-2)'}
          />
          {/* Upright units are about one pixel on a phone; flat lanes are named above the board. */}
          {!flat && (
            <text x={lane.x + 6} y={lane.y + 18} fontSize={14} fill="var(--chalk-2)">
              {positionLabel(lane.position_group)}
            </text>
          )}
        </g>
      ))}
      <line {...board.hitLine} stroke="var(--magnet-yellow)" strokeWidth={3} />
    </svg>
  );
}

export function PickBackdrop({ layouts }: { layouts: { flat: PickBoard; upright: PickBoard } }) {
  return (
    <>
      <ul
        aria-hidden="true"
        className="absolute bottom-full left-0 hidden w-full auto-cols-fr grid-flow-col pb-1 text-center text-sm text-chalk-2 lg:grid"
      >
        {layouts.flat.lanes.map((lane) => (
          <li key={lane.position_group}>{positionLabel(lane.position_group)}</li>
        ))}
      </ul>
      <Backdrop board={layouts.flat} flat />
      <Backdrop board={layouts.upright} flat={false} />
    </>
  );
}
