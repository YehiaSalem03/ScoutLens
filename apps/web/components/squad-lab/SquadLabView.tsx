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
import { useQueries, useQuery } from '@tanstack/react-query';
import { useQueryStates } from 'nuqs';
import { useEffect, useId, useState } from 'react';
import { flyToShortlist } from '@/components/motion/fly-to-shortlist';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Select } from '@/components/ui/Input';
import { Skeleton } from '@/components/ui/Skeleton';
import { displayName } from '@/lib/format';
import {
  fetchLineup,
  fetchPlayerHeader,
  postWhatIf,
  type SquadLineup,
  type WhatIfBody,
} from '@/lib/api';
import {
  assignmentKey,
  assignmentsFromKeys,
  buildWhatIfBody,
  DEFAULT_ASSUMPTIONS,
  squadLabParsers,
  type Assumptions,
  type ScenarioAssignment,
} from '@/lib/squad-lab-params';
import { entryKey } from '@/lib/storage/shortlist-schema';
import { addEntry, shortlistStore, type NewEntry } from '@/lib/storage/shortlist-store';
import { useShortlist } from '@/lib/storage/use-shortlist';
import { strings } from '@/lib/strings';
import { EstimatePanel, type EstimateState } from './EstimatePanel';
import { Formation } from './Formation';
import { isOwnPlayer, ShortlistTray, type TrayEntry } from './ShortlistTray';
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
  return {
    ...swap.entry,
    column: 'watching',
    notes: '',
    tags: [],
    added_at: '',
    rating: null,
    example: true,
  };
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
              // A scenario from a link waits for a first team; moving between teams starts clean.
              ...(team === null ? {} : { a: null, ms: null, fr: null }),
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
        <EmptyState title={T.noTeamTitle}>
          {T.noTeamBody}
          {params.a && params.a.length > 0 && (
            <span className="mt-2 block" data-testid="link-pending">
              {T.fromLinkPending(params.a.length)}
            </span>
          )}
        </EmptyState>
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

/** True when two requests differ only in their what-if controls. */
function sameSwap(a: WhatIfBody, b: WhatIfBody): boolean {
  return (
    a.teamId === b.teamId &&
    a.comp === b.comp &&
    a.slot === b.slot &&
    a.outgoingId === b.outgoingId &&
    a.incomingId === b.incomingId &&
    a.incomingComp === b.incomingComp
  );
}

const slotGroup = (slotId: string) => slotId.replace(/\d+$/, '');

/**
 * Where a link's players start. A slot that is in this team's lineup is used as named; one that is
 * not (a shadow team in another formation) falls to the first free slot of the same position group.
 */
export function placeLinkRefs(
  refs: readonly ScenarioAssignment[],
  slotIds: readonly string[],
): Record<string, string> {
  const placed: Record<string, string> = {};
  const rest: ScenarioAssignment[] = [];
  for (const r of refs) {
    if (slotIds.includes(r.slot) && !(r.slot in placed)) placed[r.slot] = assignmentKey(r);
    else rest.push(r);
  }
  for (const r of rest) {
    const free = slotIds.find((id) => slotGroup(id) === slotGroup(r.slot) && !(id in placed));
    if (free) placed[free] = assignmentKey(r);
  }
  return placed;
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
  const [params, setParams] = useQueryStates(squadLabParsers, { history: 'replace' });
  const sample = example ? exampleEntry(example) : null;
  const shortlisted: TrayEntry[] = sample ? [sample, ...data.entries] : data.entries;

  // The link's players, fixed when the lab opens so unassigning one does not make it vanish.
  const [linkRefs] = useState<ScenarioAssignment[]>(() => (example ? [] : (params.a ?? [])));
  const missing = [
    ...new Map(
      linkRefs
        .filter((r) => !data.entries.some((e) => entryKey(e) === assignmentKey(r)))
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
  const entries: TrayEntry[] = shortlisted;
  const byKey = new Map<string, TrayEntry>(
    [...shortlisted, ...linkEntries].map((e) => [entryKey(e), e]),
  );
  const slotIds = new Set(lineup.slots.map((s) => s.slot_id));
  // slot id -> entry key. The example opens with its swap already made; a scenario link with its own.
  const [assigned, setAssigned] = useState<Record<string, string>>(() => {
    if (example && sample) return { [example.slotId]: entryKey(sample) };
    return placeLinkRefs(
      linkRefs,
      lineup.slots.map((s) => s.slot_id),
    );
  });
  const [selected, setSelected] = useState<string | null>(
    example?.slotId ?? Object.keys(assigned)[0] ?? null,
  );
  const [assumptions, setAssumptions] = useState<Assumptions>({
    ...DEFAULT_ASSUMPTIONS,
    minutesShare: params.ms ?? DEFAULT_ASSUMPTIONS.minutesShare,
    finishingRegresses: params.fr ?? false,
  });
  const settled = useDebounced(assumptions, DEBOUNCE_MS);
  // The slot the visitor last filled, so only his magnet settles; a link's players just appear.
  const [placed, setPlaced] = useState<string | null>(null);

  // A teammate cannot come in for a teammate, so such an assignment is left out everywhere.
  const usable = Object.fromEntries(
    Object.entries(assigned).filter(([, k]) => {
      const e = byKey.get(k);
      return !e || !isOwnPlayer(e, lineup.name);
    }),
  );

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor),
  );

  /** The scenario in the address bar: assignments of real players (never the sample) and the toggles. */
  function writeScenario(nextAssigned: Record<string, string>, a: Assumptions) {
    const list = assignmentsFromKeys(
      Object.fromEntries(Object.entries(nextAssigned).filter(([, k]) => !byKey.get(k)?.example)),
    );
    void setParams({
      a: list.length > 0 ? list : null,
      ms: a.minutesShare === DEFAULT_ASSUMPTIONS.minutesShare ? null : a.minutesShare,
      fr: a.finishingRegresses ? true : null,
    });
  }

  function assign(key: string, slotId: string | null) {
    const entry = byKey.get(key);
    if (slotId && entry && isOwnPlayer(entry, lineup.name)) return;
    const next = Object.fromEntries(Object.entries(assigned).filter(([, k]) => k !== key));
    if (slotId) next[slotId] = key;
    setAssigned(next);
    setPlaced(slotId);
    setSelected(slotId);
    writeScenario(next, settled);
  }

  // The sliders reach the address bar once they settle, like the request they drive.
  const urlMs = params.ms ?? DEFAULT_ASSUMPTIONS.minutesShare;
  const urlFr = params.fr ?? false;
  useEffect(() => {
    if (settled.minutesShare !== urlMs || settled.finishingRegresses !== urlFr)
      writeScenario(assigned, settled);
    // Only a settled slider change writes; the URL values are what it is compared with.
  }, [settled.minutesShare, settled.finishingRegresses]);

  const slotOfEntry = Object.fromEntries(Object.entries(usable).map(([slot, key]) => [key, slot]));
  const incomingBySlot = Object.fromEntries(
    Object.entries(usable).flatMap(([slot, key]) => {
      const entry = byKey.get(key);
      return entry ? [[slot, entry.name]] : [];
    }),
  );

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
          placed={placed}
          onSelect={setSelected}
        />
        <div className="space-y-4">
          <ShortlistTray
            entries={entries}
            slots={lineup.slots}
            slotOfEntry={slotOfEntry}
            teamName={lineup.name}
            linkEntries={linkEntries}
            linkStatus={linkLoading ? 'loading' : 'ready'}
            linkFailed={linkFailed}
            onAssign={assign}
            onAdd={(entry, from) => {
              shortlistStore.update((d) => addEntry(d, entry));
              const key = entryKey(entry);
              if (shortlistStore.getSnapshot().data.entries.some((e) => entryKey(e) === key))
                flyToShortlist(from);
            }}
            exampleHref={`/squad-lab?team=${lineup.team_id}&example=1&comp=${encodeURIComponent(lineup.comp_season)}`}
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
