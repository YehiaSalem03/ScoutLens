'use client';

/** What can be done with the ticked rows. */
import Link from 'next/link';
import { Button, buttonClass } from '@/components/ui/Button';
import type { PlayerSearchRow } from '@/lib/api';
import { strings } from '@/lib/strings';
import { compareHref } from './result-row';
import { MAX_COMPARE } from './useRowSelection';

export function SelectionBar({
  chosen,
  distinctPlayers,
  canCompare,
  onAdd,
  onClear,
}: {
  chosen: readonly PlayerSearchRow[];
  distinctPlayers: number;
  canCompare: boolean;
  /** Takes the button's box, which the flight to the shortlist starts from. */
  onAdd: (from: DOMRect) => void;
  onClear: () => void;
}) {
  return (
    <div
      role="region"
      aria-label={strings.home.selectedCount(chosen.length)}
      className="flex flex-wrap items-center gap-2 rounded-board border border-line-strong bg-slate-2 px-4 py-3"
    >
      <p className="mr-auto text-base font-semibold text-chalk">
        {strings.home.selectedCount(chosen.length)}
      </p>
      {canCompare ? (
        <Link href={compareHref(chosen)} className={buttonClass('primary', 'sm')}>
          {strings.home.compareSelected}
        </Link>
      ) : (
        <>
          {/* Visible text, not a title: touch and keyboard users never see a tooltip on a disabled button. */}
          <span id="compare-hint" className="text-sm text-chalk-2">
            {distinctPlayers > MAX_COMPARE ? strings.home.compareMax : strings.home.compareNeed}
          </span>
          <Button size="sm" variant="primary" disabled aria-describedby="compare-hint">
            {strings.home.compareSelected}
          </Button>
        </>
      )}
      <Button size="sm" onClick={(e) => onAdd(e.currentTarget.getBoundingClientRect())}>
        {strings.home.addSelected}
      </Button>
      <Button size="sm" variant="ghost" onClick={onClear}>
        {strings.home.clearSelection}
      </Button>
    </div>
  );
}
