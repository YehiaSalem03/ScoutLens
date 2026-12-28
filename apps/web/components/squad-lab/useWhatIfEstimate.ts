'use client';

/** The what-if request for the selected slot, and what the estimate panel should show for it. */
import { useQuery } from '@tanstack/react-query';
import { postWhatIf, type SquadLineup, type WhatIfBody } from '@/lib/api';
import { buildWhatIfBody, type Assumptions } from '@/lib/squad-lab-params';
import { strings } from '@/lib/strings';
import type { EstimateState } from './EstimatePanel';
import { sameSwap } from './scenario';
import type { TrayEntry } from './ShortlistTray';

export function useWhatIfEstimate({
  dataVersion,
  lineup,
  selected,
  usable,
  byKey,
  settled,
  linkLoading,
}: {
  dataVersion: string;
  lineup: SquadLineup;
  selected: string | null;
  /** slot id -> entry key of the player coming in. */
  usable: Readonly<Record<string, string>>;
  byKey: ReadonlyMap<string, TrayEntry>;
  settled: Assumptions;
  linkLoading: boolean;
}) {
  const T = strings.squadLab;
  const slot = lineup.slots.find((s) => s.slot_id === selected) ?? null;
  const incoming = selected ? byKey.get(usable[selected] ?? '') : undefined;
  const incomingPending = Boolean(selected && usable[selected] && !incoming && linkLoading);
  const outgoing = slot?.player ?? null;
  const body =
    slot && incoming && outgoing
      ? buildWhatIfBody({
          teamId: lineup.team_id,
          comp: lineup.comp_season,
          slot: slot.slot_id as WhatIfBody['slot'],
          outgoingId: outgoing.player_id,
          incoming,
          assumptions: settled,
        })
      : null;

  const estimate = useQuery({
    queryKey: ['whatif', dataVersion, body],
    queryFn: () => postWhatIf(body as NonNullable<typeof body>),
    enabled: body !== null,
    // Only a slider moved: keep the figures on screen, marked stale, until the new ones arrive.
    placeholderData: (previous, previousQuery) => {
      const before = previousQuery?.queryKey[2] as WhatIfBody | null | undefined;
      return before && body && sameSwap(before, body) ? previous : undefined;
    },
  });

  let state: EstimateState;
  if (incomingPending) state = { kind: 'loading' };
  else if (!slot || !incoming) state = { kind: 'idle', message: T.chooseSlotBody };
  else if (!outgoing) state = { kind: 'idle', message: T.slotNoPlayer };
  else if (estimate.isError) state = { kind: 'error', retry: () => void estimate.refetch() };
  else if (estimate.data)
    state = { kind: 'ready', result: estimate.data, stale: estimate.isPlaceholderData };
  else state = { kind: 'loading' };

  return { state, outgoing, incoming };
}
