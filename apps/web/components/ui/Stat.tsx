import type { ReactNode } from 'react';
import { cn } from './cn';
import { TONE_TEXT, type Tone } from './Badge';

/**
 * The one KPI tile: label, a big figure, and an optional hint line. Render inside a `<dl>`
 * (use `StatGrid`). `delta` is a signed string like "+13.1" and the arrow is printed as text,
 * so a green or red figure is always backed by a sign and a symbol.
 */
export function Stat({
  label,
  value,
  hint,
  tone = 'neutral',
  size = 'md',
  className,
  testId,
}: {
  label: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
  tone?: Tone;
  size?: 'md' | 'lg' | 'hero';
  className?: string;
  testId?: string;
}) {
  return (
    <div data-testid={testId} className={cn('rounded-md bg-surface-raised p-3', className)}>
      <dt className="text-xs font-medium uppercase tracking-wide text-ink-muted">{label}</dt>
      <dd
        className={cn(
          'num font-semibold',
          size === 'hero' ? 'text-5xl' : size === 'lg' ? 'text-3xl' : 'text-2xl',
          TONE_TEXT[tone],
        )}
      >
        {value}
      </dd>
      {hint && <dd className="text-xs text-ink-muted">{hint}</dd>}
    </div>
  );
}

export function StatGrid({
  children,
  className,
  testId,
}: {
  children: ReactNode;
  className?: string;
  testId?: string;
}) {
  return (
    <dl data-testid={testId} className={cn('grid grid-cols-2 gap-3 sm:grid-cols-3', className)}>
      {children}
    </dl>
  );
}
