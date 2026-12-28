import type { ReactNode } from 'react';
import { PitchLines } from '@/components/pitch/PortraitPitchLines';
import { cn } from '@/components/ui/cn';

/** Keeps a name readable where it crosses pitch lines: a stroke in the pitch colour under the fill, on a pitch-coloured plate so a line never touches the letters. The padding keeps the clamp from clipping the stroke. */
const HALO = '[-webkit-text-stroke:6px_var(--slate-2)] [paint-order:stroke_fill]';

/**
 * A name under a slot's magnet. Below `sm` slots sit too close for full names, so it shows the
 * short one and never breaks it mid-word; from `sm` up it shows the full one. It is a picture of
 * the name only: the slot's button carries the full name for assistive tech.
 */
export function SlotLabel({
  full,
  short,
  className,
  testId,
}: {
  full: string;
  short: string;
  className?: string;
  testId?: string;
}) {
  return (
    <span
      aria-hidden="true"
      data-testid={testId}
      data-slot-label=""
      className={cn(
        '-my-1 line-clamp-2 rounded-ctl bg-slate-2 py-1 text-center text-sm font-medium leading-tight max-sm:tracking-tight sm:break-words sm:px-1',
        HALO,
        className,
      )}
    >
      <span className="sm:hidden">{short}</span>
      <span className="max-sm:hidden">{full}</span>
    </span>
  );
}

/** The drawn pitch the squad lab and the shadow team share: slots are placed on it in percent. */
export function Pitch({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        'relative mx-auto aspect-[68/100] w-full max-w-xl rounded-board bg-slate-2',
        className,
      )}
    >
      <PitchLines />
      {children}
    </div>
  );
}
