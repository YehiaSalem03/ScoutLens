'use client';

import { AlertTriangle } from 'lucide-react';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { strings } from '@/lib/strings';
import { Button } from './Button';
import { cn } from './cn';

/** Retry for a server-rendered page: asks Next to render the route again. */
function RefreshButton({ label }: { label: string }) {
  const router = useRouter();
  return (
    <Button size="sm" variant="primary" onClick={() => router.refresh()}>
      {label}
    </Button>
  );
}

/**
 * The one failure block: one message that says what happened and what to do, and a retry.
 * `onRetry` re-runs a client fetch; `refresh` re-renders a server page. Announced with
 * `role="alert"`. Never mentions how the service is deployed.
 */
export function ErrorState({
  title = strings.ui.errorState.title,
  children,
  onRetry,
  refresh = false,
  retryLabel = strings.ui.retry,
  action,
  className,
}: {
  title?: string;
  children?: ReactNode;
  onRetry?: () => void;
  refresh?: boolean;
  retryLabel?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={cn('rounded-board border border-danger/50 bg-slate p-4', className)}
    >
      <p className="flex items-center gap-2 font-semibold text-danger">
        <AlertTriangle aria-hidden="true" className="size-4 shrink-0" />
        {title}
      </p>
      {children ? <div className="mt-1 text-base text-chalk-2">{children}</div> : null}
      {onRetry || refresh || action ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {onRetry ? (
            <Button size="sm" variant="primary" onClick={onRetry}>
              {retryLabel}
            </Button>
          ) : refresh ? (
            <RefreshButton label={retryLabel} />
          ) : null}
          {action}
        </div>
      ) : null}
    </div>
  );
}
