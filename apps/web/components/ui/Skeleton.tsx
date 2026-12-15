import { strings } from '@/lib/strings';
import { cn } from './cn';

/** A pulsing placeholder block; size it with classes. Decorative: wrap in a status for a11y. */
export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn('motion-safe:animate-pulse rounded-ctl bg-slate-2', className)}
    />
  );
}

/** A card-shaped block. Not a status of its own: the page skeleton announces once. */
function CardBlock({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn('space-y-3 rounded-lg border border-line bg-slate p-4', className)}
    >
      <Skeleton className="h-4 w-1/3" />
      <Skeleton className="h-3 w-2/3" />
      <Skeleton className="h-28 w-full" />
    </div>
  );
}

function CardGrid({ count }: { count: number }) {
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: count }, (_, i) => (
        <CardBlock key={i} />
      ))}
    </div>
  );
}

function Rows({ count, className }: { count: number; className?: string }) {
  return (
    <div className={cn('space-y-2', className)}>
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} className="h-11 w-full" />
      ))}
    </div>
  );
}

function TitleBlock({ lines = 2 }: { lines?: 1 | 2 }) {
  return (
    <div className="space-y-2 border-b-2 border-line pb-5">
      <Skeleton className="h-8 w-72 max-w-full" />
      {lines === 2 && <Skeleton className="h-4 w-96 max-w-full" />}
    </div>
  );
}

function TabRow({ count }: { count: number }) {
  return (
    <div className="flex gap-3 border-b border-line pb-2">
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} className="h-7 w-24" />
      ))}
    </div>
  );
}

function IdentityHero() {
  return (
    <div className="flex items-center gap-4 rounded-lg border border-line bg-slate p-5">
      <Skeleton className="size-16 shrink-0 rounded-full" />
      <div className="flex-1 space-y-2">
        <Skeleton className="h-8 w-64 max-w-full" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
    </div>
  );
}

/** The shape of each route, so the page does not jump when data arrives. */
export type SkeletonShape =
  'generic' | 'home' | 'profile' | 'similar' | 'report' | 'league' | 'team' | 'matches' | 'replay';

const SHAPES: Record<SkeletonShape, { width: string; body: () => React.ReactNode }> = {
  generic: {
    width: 'max-w-7xl',
    body: () => (
      <>
        <TitleBlock />
        <div className="grid gap-3 sm:grid-cols-3">
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Skeleton className="h-64" />
          <Skeleton className="h-64" />
        </div>
      </>
    ),
  },
  home: {
    width: 'max-w-7xl',
    body: () => (
      <>
        <Skeleton className="h-72 w-full rounded-lg" />
        <div className="space-y-2">
          <Skeleton className="h-7 w-56" />
          <Skeleton className="h-4 w-96 max-w-full" />
        </div>
        <Skeleton className="h-11 w-full" />
        <Rows count={8} />
      </>
    ),
  },
  profile: {
    width: 'max-w-7xl',
    body: () => (
      <>
        <IdentityHero />
        <TabRow count={4} />
        <CardGrid count={6} />
      </>
    ),
  },
  similar: {
    width: 'max-w-6xl',
    body: () => (
      <>
        <Skeleton className="h-4 w-64" />
        <IdentityHero />
        <Skeleton className="h-12 w-full" />
        <CardGrid count={6} />
      </>
    ),
  },
  report: {
    width: 'max-w-4xl',
    body: () => (
      <>
        <TitleBlock />
        <CardBlock />
        <div className="grid gap-4 md:grid-cols-2">
          <CardBlock />
          <CardBlock />
        </div>
      </>
    ),
  },
  league: {
    width: 'max-w-5xl',
    body: () => (
      <>
        <TitleBlock />
        <Rows count={10} />
      </>
    ),
  },
  team: {
    width: 'max-w-7xl',
    body: () => (
      <>
        <Skeleton className="h-4 w-56" />
        <Skeleton className="h-44 w-full rounded-lg" />
        <TabRow count={5} />
        <CardGrid count={6} />
      </>
    ),
  },
  matches: {
    width: 'max-w-4xl',
    body: () => (
      <>
        <TitleBlock />
        <Skeleton className="h-10 w-full" />
        <Rows count={8} />
      </>
    ),
  },
  replay: {
    width: 'max-w-6xl',
    body: () => (
      <>
        <TitleBlock />
        <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Skeleton className="aspect-[3/2] w-full rounded-lg" />
          <div className="space-y-3">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-40 w-full" />
          </div>
        </div>
        <Skeleton className="h-12 w-full" />
      </>
    ),
  },
};

/** A page-sized loading placeholder with one status for screen readers (route `loading.tsx`). */
export function PageSkeleton({
  shape = 'generic',
  label = strings.ui.pageLoading,
}: {
  shape?: SkeletonShape;
  label?: string;
}) {
  const { width, body } = SHAPES[shape];
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      className={cn('mx-auto space-y-6', width)}
    >
      {body()}
    </div>
  );
}
