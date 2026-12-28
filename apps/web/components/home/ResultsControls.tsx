'use client';

/** The controls around the results: the view switch, the pager and the way out of no results. */
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import type { HomeParams, HomeView } from '@/lib/home-params';
import { strings } from '@/lib/strings';

export function ViewToggle({ view, onView }: { view: HomeView; onView: (view: HomeView) => void }) {
  return (
    <div role="group" aria-label={strings.home.compact.viewLabel} className="flex gap-1">
      {(['compact', 'detailed'] as const).map((v) => (
        <Button
          key={v}
          size="sm"
          variant={view === v ? 'primary' : 'secondary'}
          aria-pressed={view === v}
          onClick={() => onView(v)}
        >
          {v === 'compact' ? strings.home.compact.viewCompact : strings.home.compact.viewDetailed}
        </Button>
      ))}
    </div>
  );
}

export function Pager({
  page,
  pages,
  onPage,
}: {
  page: number;
  pages: number;
  onPage: (p: number) => void;
}) {
  return (
    <nav aria-label="Pagination" className="flex items-center justify-end gap-3 text-base">
      <Button size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        {strings.home.previous}
      </Button>
      <span className="text-chalk-2">{strings.home.page(page, pages)}</span>
      <Button size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>
        {strings.home.next}
      </Button>
    </nav>
  );
}

export function NoResults({
  params,
  onClear,
  onAllPositions,
}: {
  params: HomeParams;
  onClear: () => void;
  onAllPositions: () => void;
}) {
  return (
    <EmptyState
      title={strings.home.emptyTitle}
      action={
        <>
          <Button size="sm" onClick={onClear}>
            {strings.home.clearFilters}
          </Button>
          {params.pos && (
            <Button size="sm" onClick={onAllPositions}>
              {strings.home.searchAllPositions}
            </Button>
          )}
        </>
      }
    >
      {strings.home.empty({
        position: params.pos ? strings.positions[params.pos].toLowerCase() + 's' : undefined,
        minMinutes: params.minMinutes,
        query: params.q.trim() || undefined,
      })}{' '}
      {strings.home.emptyHint}
    </EmptyState>
  );
}
