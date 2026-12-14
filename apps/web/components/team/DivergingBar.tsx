import { cn } from '@/components/ui/cn';

/**
 * Points above or below expectation as a bar that grows from a neutral midpoint: right (blue) for
 * above, left (red) for below. `max` is the largest absolute value in the table, so every bar in
 * it shares one scale. Decorative: the signed figure printed beside it carries the value.
 */
export function DivergingBar({ value, max }: { value: number; max: number }) {
  const share = max > 0 ? Math.min(50, (Math.abs(value) / max) * 50) : 0;
  return (
    <span
      aria-hidden="true"
      className="relative block h-3 w-full min-w-20 rounded-token bg-slate-2"
    >
      <span className="absolute inset-y-0 left-1/2 w-px bg-line-strong" />
      {share > 0 && (
        <span
          className={cn(
            'absolute inset-y-0',
            value > 0
              ? 'left-1/2 rounded-r-token bg-chart-2'
              : 'right-1/2 rounded-l-token bg-chart-1',
          )}
          style={{ width: `${share}%` }}
        />
      )}
    </span>
  );
}
