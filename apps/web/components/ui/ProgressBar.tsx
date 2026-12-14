import { cn } from './cn';
import './overlay.css';

/**
 * A thin progress line. With `value` (0 to 100) it fills to that point; without it, a bar runs
 * along the track for work of unknown length (a refetch). `label` is the accessible name.
 */
export function ProgressBar({
  label,
  value,
  className,
}: {
  label: string;
  value?: number;
  className?: string;
}) {
  const determinate = typeof value === 'number';
  const pct = determinate ? Math.min(100, Math.max(0, value)) : undefined;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      {...(pct !== undefined ? { 'aria-valuenow': pct } : {})}
      className={cn('h-0.5 w-full overflow-hidden rounded-token bg-line', className)}
    >
      {pct !== undefined ? (
        <div
          className="h-full w-full origin-left bg-marker transition-transform duration-(--dur-2) ease-out"
          style={{ transform: `scaleX(${pct / 100})` }}
        />
      ) : (
        <div className="sl-progress-run h-full w-2/5 rounded-token bg-marker" />
      )}
    </div>
  );
}
