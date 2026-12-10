'use client';

import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
} from '@dnd-kit/core';
import { useQuery } from '@tanstack/react-query';
import { useQueryStates } from 'nuqs';
import { useEffect, useId, useState } from 'react';
import { EmptyState } from '@/components/ui/EmptyState';
import { Select } from '@/components/ui/Input';
import { displayName } from '@/lib/format';
import { fetchLineup, postWhatIf, type SquadLineup, type WhatIfBody } from '@/lib/api';
import {
  buildWhatIfBody,
  DEFAULT_ASSUMPTIONS,
  squadLabParsers,
  type Assumptions,
} from '@/lib/squad-lab-params';
import { entryKey, type ShortlistEntry } from '@/lib/storage/shortlist-schema';
import { useShortlist } from '@/lib/storage/use-shortlist';
import { strings } from '@/lib/strings';
import { EstimatePanel, type EstimateState } from './EstimatePanel';
import { Formation } from './Formation';
import { ShortlistTray } from './ShortlistTray';
import { WhatIfSliders } from './WhatIfSliders';

/** Quiet period before a slider drag becomes a request. */
const DEBOUNCE_MS = 200;

function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

export interface TeamOption {
  team_id: number;
  name: string;
}

/**
 * The squad lab body. The team is URL state; slot assignments and sliders are local scratch.
 * The inner `Lab` is keyed by team so switching team starts clean instead of carrying an
 * assignment to a slot that now holds somebody else.
 */
export function SquadLabView({
  dataVersion,
  teams,
  competitionCount,
  initialLineup,
}: {
  dataVersion: string;
  teams: readonly TeamOption[];
  competitionCount: number;
  initialLineup: SquadLineup | null;
}) {
  const [params, setParams] = useQueryStates(squadLabParsers, { history: 'push' });
  const selectId = useId();
  const T = strings.squadLab;
  const team = params.team;
  const comp = params.comp ?? undefined;

  const lineup = useQuery({
    queryKey: ['lineup', dataVersion, team, comp ?? ''],
    queryFn: () => fetchLineup(team as number, comp),
    enabled: team !== null,
    // Immutable within one data version (same rule as Providers), so never refetch on mount.
    staleTime: Infinity,
    // The server rendered the URL we hydrated with, so its lineup belongs to that URL only.
    ...(initialLineup &&
    initialLineup.team_id === team &&
    (!comp || comp === initialLineup.comp_season)
      ? { initialData: initialLineup }
      : {}),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={selectId} className="text-sm">
          {T.teamLabel}
        </label>
        <Select
          id={selectId}
          value={team ?? ''}
          onChange={(e) =>
            void setParams({
              team: e.target.value === '' ? null : Number(e.target.value),
              comp: null,
            })
          }
        >
          <option value="">{T.pickTeam}</option>
          {teams.map((t) => (
            <option key={t.team_id} value={t.team_id}>
              {t.name}
            </option>
          ))}
        </Select>
      </div>
      {team === null ? (
        <EmptyState title={T.noTeamTitle}>{T.noTeamBody}</EmptyState>
      ) : lineup.data === undefined ? (
        lineup.isError ? (
          <EmptyState title={T.lineupErrorTitle}>{T.errorBody}</EmptyState>
        ) : (
          <p role="status" className="text-sm text-ink-muted">
            {T.loading}
          </p>
        )
      ) : lineup.data === null ? (
        <EmptyState title={T.teamUnknownTitle}>{T.teamUnknownBody}</EmptyState>
      ) : (
        <Lab
          key={`${lineup.data.team_id}|${lineup.data.comp_season}`}
          lineup={lineup.data}
          dataVersion={dataVersion}
          competitionCount={competitionCount}
        />
      )}
    </div>
  );
}

function Lab({
  lineup,
  dataVersion,
  competitionCount,
}: {
  lineup: SquadLineup;
  dataVersion: string;
  competitionCount: number;
}) {
  const { data } = useShortlist();
  const T = strings.squadLab;
  const byKey = new Map<string, ShortlistEntry>(data.entries.map((e) => [entryKey(e), e]));
  // slot id -> shortlist entry key.
  const [assigned, setAssigned] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [assumptions, setAssumptions] = useState<Assumptions>(DEFAULT_ASSUMPTIONS);
  const settled = useDebounced(assumptions, DEBOUNCE_MS);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor),
  );
  const slotIds = new Set(lineup.slots.map((s) => s.slot_id));

  function assign(key: string, slotId: string | null) {
    setAssigned((prev) => {
      const next = Object.fromEntries(Object.entries(prev).filter(([, k]) => k !== key));
      if (slotId) next[slotId] = key;
      return next;
    });
    setSelected(slotId);
  }

  const slotOfEntry = Object.fromEntries(
    Object.entries(assigned).map(([slot, key]) => [key, slot]),
  );
  const incomingBySlot = Object.fromEntries(
    Object.entries(assigned).flatMap(([slot, key]) => {
      const entry = byKey.get(key);
      return entry ? [[slot, entry.name]] : [];
    }),
  );

  const slot = lineup.slots.find((s) => s.slot_id === selected) ?? null;
  const incoming = selected ? byKey.get(assigned[selected] ?? '') : undefined;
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
  });

  let state: EstimateState;
  if (!slot || !incoming) state = { kind: 'idle', message: T.chooseSlotBody };
  else if (!outgoing) state = { kind: 'idle', message: T.slotNoPlayer };
  else if (estimate.isError) state = { kind: 'error', retry: () => void estimate.refetch() };
  else if (estimate.data) state = { kind: 'ready', result: estimate.data };
  else state = { kind: 'loading' };

  const nameOf = (id: unknown) => byKey.get(String(id))?.name ?? 'player';
  const announcements: Announcements = {
    onDragStart: ({ active }) => T.announce.pickedUp(nameOf(active.id)),
    onDragOver: ({ active, over }) =>
      over ? T.announce.over(nameOf(active.id), String(over.id)) : undefined,
    onDragEnd: ({ active, over }) =>
      over
        ? T.announce.dropped(nameOf(active.id), String(over.id))
        : T.announce.cancelled(nameOf(active.id)),
    onDragCancel: ({ active }) => T.announce.cancelled(nameOf(active.id)),
  };
  function onDragEnd({ active, over }: DragEndEvent) {
    if (over && slotIds.has(String(over.id))) assign(String(active.id), String(over.id));
  }

  return (
    <DndContext sensors={sensors} onDragEnd={onDragEnd} accessibility={{ announcements }}>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <Formation
          lineup={lineup}
          incomingBySlot={incomingBySlot}
          selected={selected}
          onSelect={setSelected}
        />
        <div className="space-y-4">
          <ShortlistTray
            entries={data.entries}
            slots={lineup.slots}
            slotOfEntry={slotOfEntry}
            onAssign={assign}
          />
          <WhatIfSliders
            value={assumptions}
            onChange={setAssumptions}
            showAdjustment={competitionCount > 1}
          />
        </div>
      </div>
      <EstimatePanel
        state={state}
        names={{
          ...(outgoing ? { outgoing: displayName(outgoing) } : {}),
          ...(incoming ? { incoming: incoming.name } : {}),
        }}
      />
    </DndContext>
  );
}
