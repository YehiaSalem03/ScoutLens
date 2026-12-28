'use client';

import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { useQueryStates } from 'nuqs';
import { flyToShortlist } from '@/components/motion/fly-to-shortlist';
import { slotAnnouncements } from '@/components/shortlist/slot-announcements';
import type { SquadLineup } from '@/lib/api';
import { displayName } from '@/lib/format';
import { squadLabParsers } from '@/lib/squad-lab-params';
import { entryKey } from '@/lib/storage/shortlist-schema';
import { addEntry, shortlistStore, type NewEntry } from '@/lib/storage/shortlist-store';
import { useShortlist } from '@/lib/storage/use-shortlist';
import { strings } from '@/lib/strings';
import { EstimatePanel } from './EstimatePanel';
import { Formation } from './Formation';
import { ShortlistTray, type TrayEntry } from './ShortlistTray';
import { useLinkedPlayers } from './useLinkedPlayers';
import { useScenario } from './useScenario';
import { useWhatIfEstimate } from './useWhatIfEstimate';
import { WhatIfSliders } from './WhatIfSliders';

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

export function Lab({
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

  const { linkRefs, linkEntries, linkFailed, linkLoading } = useLinkedPlayers(
    dataVersion,
    () => (example ? [] : (params.a ?? [])),
    data.entries,
  );
  const byKey = new Map<string, TrayEntry>(
    [...shortlisted, ...linkEntries].map((e) => [entryKey(e), e]),
  );
  const slotIds = new Set(lineup.slots.map((s) => s.slot_id));
  const { usable, selected, setSelected, assumptions, setAssumptions, settled, placed, assign } =
    useScenario({ lineup, example, sample, linkRefs, byKey, params, setParams });

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor),
  );

  const slotOfEntry = Object.fromEntries(Object.entries(usable).map(([slot, key]) => [key, slot]));
  const incomingBySlot = Object.fromEntries(
    Object.entries(usable).flatMap(([slot, key]) => {
      const entry = byKey.get(key);
      return entry ? [[slot, entry.name]] : [];
    }),
  );

  const { state, outgoing, incoming } = useWhatIfEstimate({
    dataVersion,
    lineup,
    selected,
    usable,
    byKey,
    settled,
    linkLoading,
  });

  const announcements = slotAnnouncements(T.announce, byKey, (slotId) => slotId);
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
            entries={shortlisted}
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
