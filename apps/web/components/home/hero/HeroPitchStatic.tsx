import type { Orientation } from '@/components/pitch/coords';
import { heroViewBox, pitchLinePaths } from './pitch-view';

const FIT: Record<Orientation, string> = {
  horizontal: 'xMaxYMid meet',
  vertical: 'xMidYMid meet',
};

function Lines({ orientation, className }: { orientation: Orientation; className: string }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox={heroViewBox(orientation)}
      preserveAspectRatio={FIT[orientation]}
      className={className}
    >
      <g fill="none" stroke="var(--chalk-2)" strokeWidth={0.35} strokeLinecap="round">
        {pitchLinePaths(orientation).map((d, i) => (
          <path key={i} d={d} />
        ))}
      </g>
    </svg>
  );
}

/**
 * The hero pitch as plain lines, rendered on the server in the same box the live pitch fills, so
 * the page does not shift when the animation loads. It is a picture only (`aria-hidden`): with no
 * data it is the whole hero pitch, lit; with data the live pitch draws over it. Both
 * orientations are in the markup and CSS picks one at the `md` breakpoint.
 */
export function HeroPitchStatic({ dim = false }: { dim?: boolean }) {
  const cls = `absolute inset-0 h-full w-full ${dim ? 'opacity-45' : ''}`;
  return (
    <>
      <Lines orientation="horizontal" className={`${cls} hidden md:block`} />
      <Lines orientation="vertical" className={`${cls} md:hidden`} />
    </>
  );
}
