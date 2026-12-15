import Link from 'next/link';
import { strings } from '@/lib/strings';
import { cn } from '@/components/ui/cn';

/**
 * A magnifying glass over the halfway line, with the red magnet (the subject) and the blue one
 * (the comparison) inside it: scouting a player against another. The handle is the marker yellow.
 * On first load the glass swings in; on hover or focus it tilts and the two magnets close in.
 * Both are CSS only (`.sl-mark` in globals.css) and the global reduced-motion guard turns them off.
 * The text is live so it follows the display font.
 */
export function Wordmark({ className }: { className?: string }) {
  return (
    <Link href="/" className={cn('sl-mark inline-flex items-center gap-2.5', className)}>
      <svg aria-hidden="true" viewBox="0 0 32 32" className="size-9 shrink-0 overflow-visible">
        <g className="sl-glass">
          <circle cx="13" cy="13" r="10" fill="var(--slate)" />
          <g fill="none" stroke="var(--chalk-2)" strokeWidth="1.2" opacity="0.55">
            <path d="M13 3V23" />
            <circle cx="13" cy="13" r="4.2" />
          </g>
          <circle className="sl-red" cx="8.6" cy="14.2" r="3" fill="var(--magnet-red)" />
          <circle className="sl-blue" cx="17.6" cy="11.4" r="3" fill="var(--magnet-blue)" />
          <circle cx="13" cy="13" r="10" fill="none" stroke="var(--chalk)" strokeWidth="2.6" />
          <path d="M20.6 20.6L28 28" stroke="#F2C94C" strokeWidth="4.2" strokeLinecap="round" />
        </g>
      </svg>
      <span className="type-display text-lg font-extrabold text-chalk">{strings.appName}</span>
    </Link>
  );
}
