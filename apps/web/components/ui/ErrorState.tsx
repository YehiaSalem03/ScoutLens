import { AlertTriangle } from 'lucide-react';
import type { ReactNode } from 'react';
import { strings } from '@/lib/strings';
import { Button } from './Button';
import { cn } from './cn';

/**
 * The one failure block: what failed, what is still fine, and a retry. Replaces the error box
 * that used to be copy-pasted per page and per card. `role="alert"` so it is announced.
 */
export function ErrorState({
  title = strings.ui.errorState.title,
  children = strings.ui.errorState.body,
  onRetry,
  retryLabel = strings.ui.retry,
  action,
  className,
}: {
  title?: string;
  children?: ReactNode;
  onRetry?: () => void;
  retryLabel?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={cn('rounded-lg border border-negative/50 bg-surface p-4', className)}
    >
      <p className="flex items-center gap-2 font-medium text-negative">
        <AlertTriangle aria-hidden="true" className="size-4 shrink-0" />
        {title}
      </p>
      <div className="mt-1 text-sm text-ink-muted">{children}</div>
      {(onRetry || action) && (
        <div className="mt-3 flex flex-wrap gap-2">
          {onRetry && (
            <Button size="sm" onClick={onRetry}>
              {retryLabel}
            </Button>
          )}
          {action}
        </div>
      )}
    </div>
  );
}
