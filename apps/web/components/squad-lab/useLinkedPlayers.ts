'use client';

/** The players a scenario link names who are not on the visitor's shortlist, fetched for it. */
import { useQueries } from '@tanstack/react-query';
import { useState } from 'react';
import { fetchPlayerHeader } from '@/lib/api';
import { displayName } from '@/lib/format';
import { assignmentKey, type ScenarioAssignment } from '@/lib/squad-lab-params';
import { entryKey } from '@/lib/storage/shortlist-schema';
import type { NewEntry } from '@/lib/storage/shortlist-store';
import type { TrayEntry } from './ShortlistTray';

export function useLinkedPlayers(
  dataVersion: string,
  fromLink: () => ScenarioAssignment[],
  shortlist: readonly NewEntry[],
) {
  // The link's players, fixed when the lab opens so unassigning one does not make it vanish.
  const [linkRefs] = useState<ScenarioAssignment[]>(fromLink);
  const missing = [
    ...new Map(
      linkRefs
        .filter((r) => !shortlist.some((e) => entryKey(e) === assignmentKey(r)))
        .map((r) => [assignmentKey(r), r]),
    ).values(),
  ];
  const linkQueries = useQueries({
    queries: missing.map((r) => ({
      queryKey: ['player-header', dataVersion, r.player_id, r.comp],
      queryFn: () => fetchPlayerHeader(r.player_id, r.comp),
      staleTime: Infinity,
    })),
  });
  const linkEntries: TrayEntry[] = [];
  let linkFailed = 0;
  missing.forEach((r, i) => {
    const q = linkQueries[i];
    if (!q || q.isPending) return;
    const h = q.data;
    if (q.isError || !h || h.comp_season !== r.comp) {
      linkFailed += 1;
      return;
    }
    linkEntries.push({
      player_id: h.player_id,
      comp_season: h.comp_season,
      name: displayName(h),
      team_name: h.team_name,
      position_group: h.position_group,
      minutes: h.minutes,
      column: 'watching',
      notes: '',
      tags: [],
      added_at: '',
      rating: null,
    });
  });
  const linkLoading = linkQueries.some((q) => q.isPending);

  return { linkRefs, linkEntries, linkFailed, linkLoading };
}
