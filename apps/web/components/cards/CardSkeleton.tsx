import { strings } from '@/lib/strings';

/** Placeholder with the card's rough footprint so the page does not jump when data arrives. */
export function CardSkeleton({ height = 220 }: { height?: number }) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={strings.card.loading}
      className="animate-pulse rounded-lg border border-line bg-surface p-4"
      style={{ minHeight: height }}
    >
      <div className="mb-3 h-4 w-1/3 rounded bg-surface-raised" />
      <div className="h-3 w-2/3 rounded bg-surface-raised" />
    </div>
  );
}
