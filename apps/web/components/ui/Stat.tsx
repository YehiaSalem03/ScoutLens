import type { ReactNode } from 'react';
import { cn } from './cn';
import { TONE_TEXT, type Tone } from './Badge';
import { TermLabel } from './Term';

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
    <div data-testid={testId} className={cn('border-t border-line pt-2', className)}>
      <dt className="text-sm text-chalk-2">
        {typeof label === 'string' ? <TermLabel label={label} /> : label}
      </dt>
      <dd
        className={cn(
          'num font-semibold',
          size === 'hero' ? 'text-5xl' : size === 'lg' ? 'text-3xl' : 'text-2xl',
          TONE_TEXT[tone],
        )}
      >
        {value}
      </dd>
      {hint && <dd className="text-sm text-chalk-2">{hint}</dd>}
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
