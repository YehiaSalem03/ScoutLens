'use client';

/** The ticked rows of the results table, and what adding them to the shortlist does. */
import { useState } from 'react';
import { toast } from 'sonner';
import { flyToShortlist } from '@/components/motion/fly-to-shortlist';
import type { PlayerSearchRow } from '@/lib/api';
import { displayName } from '@/lib/format';
import { addEntry, shortlistStore } from '@/lib/storage/shortlist-store';
import { strings } from '@/lib/strings';
import { rowKey } from './result-row';

export const MAX_COMPARE = 3;

export function useRowSelection() {
  // Selection survives paging and re-sorting: a scout builds a short list across several pages.
  const [selected, setSelected] = useState<ReadonlyMap<string, PlayerSearchRow>>(new Map());
  function toggle(row: PlayerSearchRow) {
    setSelected((prev) => {
      const next = new Map(prev);
      if (!next.delete(rowKey(row))) next.set(rowKey(row), row);
      return next;
    });
  }
  const chosen = [...selected.values()];
  const distinctPlayers = new Set(chosen.map((r) => r.player_id)).size;
  const canCompare = distinctPlayers >= 2 && distinctPlayers <= MAX_COMPARE;

  function addSelected(from: DOMRect) {
    const before = shortlistStore.getSnapshot().data.entries.length;
    shortlistStore.update((d) =>
      chosen.reduce(
        (acc, r) =>
          addEntry(acc, {
            player_id: r.player_id,
            comp_season: r.comp_season,
            name: displayName(r),
            team_name: r.team_name,
            position_group: r.position_group,
            minutes: r.minutes,
          }),
        d,
      ),
    );
    const added = shortlistStore.getSnapshot().data.entries.length - before;
    if (added > 0) {
      flyToShortlist(from);
      toast.success(strings.home.addedMany(added));
    } else toast.info(strings.home.alreadyListed);
    // The selection bar closes with its button, so leave focus on the first row that was picked.
    document
      .querySelector<HTMLInputElement>('[data-testid="player-row"] input:checked')
      ?.focus({ preventScroll: true });
    setSelected(new Map());
  }

  const clear = () => setSelected(new Map());

  return { selected, chosen, distinctPlayers, canCompare, toggle, addSelected, clear };
}
