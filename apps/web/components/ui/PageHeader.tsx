import type { ReactNode } from 'react';
import { cn } from './cn';

/**
 * The editorial header band that opens a key screen: a small kicker above the title, a one-line
 * takeaway, optional hero stats and actions. Everything below it is dense; this is where the
 * eye lands first.
 */
export function PageHeader({
  kicker,
  title,
  takeaway,
  stats,
  actions,
  className,
}: {
  kicker?: ReactNode;
  title: ReactNode;
  takeaway?: ReactNode;
  stats?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cn('space-y-3 border-b border-line pb-5', className)}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          {kicker && (
            <p className="text-xs font-semibold uppercase tracking-wider text-brand-500">
              {kicker}
            </p>
          )}
          <h1 className="text-3xl font-semibold text-ink">{title}</h1>
          {takeaway && <p className="max-w-prose text-base text-ink-muted">{takeaway}</p>}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </div>
      {stats}
    </header>
  );
}
