import { strings } from '@/lib/strings';
import { cn } from './cn';

/** A pulsing placeholder block; size it with classes. Decorative: wrap in a status for a11y. */
export function Skeleton({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cn('animate-pulse rounded bg-surface-raised', className)} />
  );
}

/** A page-sized loading placeholder with one status for screen readers (route `loading.tsx`). */
export function PageSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label={strings.ui.pageLoading} className="space-y-6">
      <div className="space-y-2 border-b border-line pb-5">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-8 w-72 max-w-full" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Skeleton className="h-20" />
        <Skeleton className="h-20" />
        <Skeleton className="h-20" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-64" />
        <Skeleton className="h-64" />
      </div>
    </div>
  );
}
