import Link from 'next/link';
import { strings } from '@/lib/strings';
import { cn } from '@/components/ui/cn';

/**
 * Two magnets, one red and one blue, overlapping on the halfway line: the subject and the
 * comparison, which is what the app does. The text is live so it follows the display font.
 */
export function Wordmark({ className }: { className?: string }) {
  return (
    <Link href="/" className={cn('inline-flex items-center gap-2', className)}>
      <svg aria-hidden="true" viewBox="0 0 28 20" className="h-5 w-7 shrink-0">
        <circle cx="10" cy="10" r="9" fill="var(--magnet-red)" />
        <circle
          cx="18"
          cy="10"
          r="9"
          fill="var(--magnet-blue)"
          stroke="var(--board)"
          strokeWidth="1.5"
        />
      </svg>
      <span className="type-display text-xl font-extrabold text-chalk">{strings.appName}</span>
    </Link>
  );
}
