'use client';

import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { useQuery } from '@tanstack/react-query';
import { useQueryStates } from 'nuqs';
import { useEffect, useId, useState } from 'react';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Select } from '@/components/ui/Input';
import { MagnetToken, initialsOf } from '@/components/ui/MagnetToken';
import { Skeleton } from '@/components/ui/Skeleton';
import { displayName } from '@/lib/format';
import { fetchLineup, postWhatIf, type SquadLineup, type WhatIfBody } from '@/lib/api';
import {
  buildWhatIfBody,
  DEFAULT_ASSUMPTIONS,
  squadLabParsers,
  type Assumptions,
} from '@/lib/squad-lab-params';
import { entryKey } from '@/lib/storage/shortlist-schema';
import type { NewEntry } from '@/lib/storage/shortlist-store';
import { useShortlist } from '@/lib/storage/use-shortlist';
import { strings } from '@/lib/strings';
import { EstimatePanel, type EstimateState } from './EstimatePanel';
import { Formation } from './Formation';
import { ShortlistTray, type TrayEntry } from './ShortlistTray';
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

/** The sample swap of `?example=1`: a player from outside the team, and the slot he comes in for. */
export interface ExampleSwap {
  slotId: string;
  entry: NewEntry;
}

/** The sample player as a tray entry. He is never written to the shortlist. */
function exampleEntry(swap: ExampleSwap): TrayEntry {
  return { ...swap.entry, column: 'watching', notes: '', tags: [], added_at: '', example: true };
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
  example,
}: {
  dataVersion: string;
  teams: readonly TeamOption[];
  competitionCount: number;
  initialLineup: SquadLineup | null;
  example: ExampleSwap | null;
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
        <label htmlFor={selectId} className="text-base">
          {T.teamLabel}
        </label>
        <Select
          id={selectId}
          value={team ?? ''}
          onChange={(e) =>
            void setParams({
              team: e.target.value === '' ? null : Number(e.target.value),
              comp: null,
              example: null,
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
          <ErrorState
            title={T.lineupErrorTitle}
            onRetry={() => void lineup.refetch()}
            retryLabel={T.retry}
          >
            {T.errorBody}
          </ErrorState>
        ) : (
          <div
            role="status"
            aria-busy="true"
            aria-label={T.loading}
            className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]"
          >
            <Skeleton className="mx-auto aspect-[68/100] w-full max-w-xl" />
            <Skeleton className="h-64" />
          </div>
        )
      ) : lineup.data === null ? (
        <EmptyState title={T.teamUnknownTitle}>{T.teamUnknownBody}</EmptyState>
      ) : (
        <Lab
          key={`${lineup.data.team_id}|${lineup.data.comp_season}`}
          lineup={lineup.data}
          dataVersion={dataVersion}
          competitionCount={competitionCount}
          example={params.example && example?.slotId ? example : null}
        />
      )}
    </div>
  );
}

function Lab({
  lineup,
  dataVersion,
  competitionCount,
  example,
}: {
  lineup: SquadLineup;
  dataVersion: string;
  competitionCount: number;
  example: ExampleSwap | null;
}) {
  const { data } = useShortlist();
  const T = strings.squadLab;
  const sample = example ? exampleEntry(example) : null;
  const entries: TrayEntry[] = sample ? [sample, ...data.entries] : data.entries;
  const byKey = new Map<string, TrayEntry>(entries.map((e) => [entryKey(e), e]));
  // slot id -> shortlist entry key. The example opens with its swap already made.
  const [assigned, setAssigned] = useState<Record<string, string>>(
    example && sample ? { [example.slotId]: entryKey(sample) } : {},
  );
  const [selected, setSelected] = useState<string | null>(example?.slotId ?? null);
  const [dragging, setDragging] = useState<string | null>(null);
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
  function onDragStart({ active }: DragStartEvent) {
    setDragging(String(active.id));
  }
  function onDragEnd({ active, over }: DragEndEvent) {
    setDragging(null);
    if (over && slotIds.has(String(over.id))) assign(String(active.id), String(over.id));
  }

  return (
    <DndContext
      sensors={sensors}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragCancel={() => setDragging(null)}
      accessibility={{ announcements }}
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <Formation
          lineup={lineup}
          incomingBySlot={incomingBySlot}
          selected={selected}
          onSelect={setSelected}
        />
        <div className="space-y-4">
          <ShortlistTray
            entries={entries}
            slots={lineup.slots}
            slotOfEntry={slotOfEntry}
            onAssign={assign}
            exampleHref={`/squad-lab?team=${lineup.team_id}&example=1&comp=${encodeURIComponent(lineup.comp_season)}`}
          />
          <WhatIfSliders
            value={assumptions}
            onChange={setAssumptions}
            showAdjustment={competitionCount > 1}
          />
        </div>
      </div>
      <DragOverlay>
        {dragging && byKey.get(dragging) ? (
          <MagnetToken
            name=""
            initials={initialsOf(byKey.get(dragging)!.name)}
            tone="blue"
            size="md"
          />
        ) : null}
      </DragOverlay>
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
