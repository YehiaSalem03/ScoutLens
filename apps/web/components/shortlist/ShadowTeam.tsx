'use client';

import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
} from '@dnd-kit/core';
import { ArrowDown, ArrowUp, X } from 'lucide-react';
import Link from 'next/link';
import { useId, useState } from 'react';
import { notifyInfo } from '@/components/layout/toasts';
import { buttonClass, IconButton } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { GripMagnet } from '@/components/ui/GripMagnet';
import { Select } from '@/components/ui/Input';
import { MagnetToken, initialsOf } from '@/components/ui/MagnetToken';
import { cn } from '@/components/ui/cn';
import { Pitch } from '@/components/squad-lab/Pitch';
import { positionLabel, slotName } from '@/lib/format';
import { scenarioHref } from '@/lib/squad-lab-params';
import {
  MAX_PER_SLOT,
  entryKey,
  type ShortlistData,
  type ShortlistEntry,
} from '@/lib/storage/shortlist-schema';
import {
  assignShadow,
  removeFromShadow,
  reorderShadow,
  setShadowFormation,
  shortlistStore,
} from '@/lib/storage/shortlist-store';
import { strings } from '@/lib/strings';
import {
  DEFAULT_SHADOW_FORMATION,
  SHADOW_FORMATION_IDS,
  shadowSlotIds,
  shadowSlots,
  type ShadowSlot,
} from './shadow-formations';

/** Keeps a name readable where it crosses pitch lines (the same halo the squad lab uses). */
const HALO = '[-webkit-text-stroke:6px_var(--slate-2)] [paint-order:stroke_fill]';

function PitchSlot({
  slot,
  ranked,
  selected,
  onSelect,
}: {
  slot: ShadowSlot;
  ranked: readonly ShortlistEntry[];
  selected: boolean;
  onSelect: () => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: slot.slot_id });
  const T = strings.shortlist.shadow;
  const first = ranked[0];
  return (
    <button
      ref={setNodeRef}
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      data-testid={`shadow-slot-${slot.slot_id}`}
      style={{ left: `${slot.x}%`, top: `${slot.y}%` }}
      className={cn(
        'absolute flex w-24 -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1 rounded-ctl p-1 outline-none',
        'focus-visible:ring-2 focus-visible:ring-magnet-blue focus-visible:ring-offset-2 focus-visible:ring-offset-slate-2',
        (isOver || selected) && 'ring-2 ring-chalk ring-offset-2 ring-offset-slate-2',
      )}
    >
      <span className="sr-only">{slotName(slot.slot_id)}</span>
      <span className="relative">
        {first ? (
          <MagnetToken name="" initials={initialsOf(first.name)} tone="red" size="md" />
        ) : (
          <span
            aria-hidden="true"
            className="block size-11 rounded-token border-2 border-dashed border-line-strong"
          />
        )}
        {ranked.length > 1 && (
          <span className="absolute -right-3 -top-2 rounded-full bg-chalk px-1.5 text-sm font-medium text-board">
            +{ranked.length - 1}
          </span>
        )}
      </span>
      <span
        className={cn(
          '-my-1 line-clamp-2 break-words rounded-ctl bg-slate-2 p-1 text-center text-sm font-medium leading-tight',
          HALO,
        )}
      >
        {first ? first.name : T.slotEmpty}
      </span>
    </button>
  );
}

function SourceItem({
  entry,
  slots,
  assignedSlot,
  onAssign,
}: {
  entry: ShortlistEntry;
  slots: readonly ShadowSlot[];
  assignedSlot: string;
  onAssign: (slotId: string | null) => void;
}) {
  const key = entryKey(entry);
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: key });
  const T = strings.shortlist.shadow;
  return (
    <li
      ref={setNodeRef}
      data-testid="shadow-source"
      style={
        transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` } : undefined
      }
      className={cn(
        'flex items-start gap-3 border-t border-line py-3 text-base',
        isDragging && 'relative z-10 opacity-80',
      )}
    >
      <button
        type="button"
        aria-label={T.dragHandle(entry.name)}
        className="cursor-grab touch-none rounded-token outline-none focus-visible:ring-2 focus-visible:ring-magnet-blue focus-visible:ring-offset-2 focus-visible:ring-offset-board"
        {...attributes}
        {...listeners}
      >
        <GripMagnet tone="red" size="md" />
      </button>
      <span className="min-w-0 flex-1 space-y-1">
        <span className="block">
          <span className="line-clamp-2 break-words font-medium text-chalk" title={entry.name}>
            {entry.name}
          </span>
          <span className="block text-sm text-chalk-2">
            {[
              entry.team_name,
              entry.position_group ? positionLabel(entry.position_group) : null,
              entry.rating ? strings.shortlist.ratingLabel(entry.rating) : null,
            ]
              .filter(Boolean)
              .join(', ')}
          </span>
        </span>
        <Select
          aria-label={T.assignLabel(entry.name)}
          value={assignedSlot}
          onChange={(e) => onAssign(e.target.value === '' ? null : e.target.value)}
          className="w-full py-1 text-sm"
        >
          <option value="">{assignedSlot === '' ? T.assignPlaceholder : T.unassign}</option>
          {slots.map((s) => (
            <option key={s.slot_id} value={s.slot_id}>
              {slotName(s.slot_id)}
            </option>
          ))}
        </Select>
      </span>
    </li>
  );
}

function SlotPanel({
  slot,
  ranked,
  onMove,
  onRemove,
}: {
  slot: ShadowSlot;
  ranked: readonly ShortlistEntry[];
  onMove: (key: string, direction: -1 | 1) => void;
  onRemove: (key: string) => void;
}) {
  const T = strings.shortlist.shadow;
  return (
    <section aria-label={T.slotPanel(slotName(slot.slot_id))} className="space-y-2">
      <h3 className="text-lg">{slotName(slot.slot_id)}</h3>
      {ranked.length === 0 ? (
        <p className="text-base text-chalk-2">{T.slotPanelEmpty}</p>
      ) : (
        <ol className="space-y-2" data-testid="shadow-ranked">
          {ranked.map((e, i) => {
            const key = entryKey(e);
            return (
              <li key={key} className="flex items-center gap-2 rounded-ctl bg-slate p-2">
                <span className="w-16 shrink-0 text-sm text-chalk-2">{T.choice(i + 1)}</span>
                <span className="min-w-0 flex-1">
                  <Link
                    href={`/players/${e.player_id}?comp=${encodeURIComponent(e.comp_season)}`}
                    className="line-clamp-2 break-words font-medium text-chalk hover:underline"
                    title={e.name}
                  >
                    {e.name}
                  </Link>
                  <Link
                    href={scenarioHref({
                      assignments: [
                        { slot: slot.slot_id, player_id: e.player_id, comp: e.comp_season },
                      ],
                    })}
                    aria-label={T.tryInLab(e.name)}
                    className="text-sm text-chalk-2 underline hover:text-chalk"
                  >
                    {T.tryInLabShort}
                  </Link>
                </span>
                <IconButton
                  label={T.moveUp(e.name)}
                  disabled={i === 0}
                  onClick={() => onMove(key, -1)}
                >
                  <ArrowUp aria-hidden="true" className="size-4" />
                </IconButton>
                <IconButton
                  label={T.moveDown(e.name)}
                  disabled={i === ranked.length - 1}
                  onClick={() => onMove(key, 1)}
                >
                  <ArrowDown aria-hidden="true" className="size-4" />
                </IconButton>
                <IconButton label={T.removeFromSlot(e.name)} onClick={() => onRemove(key)}>
                  <X aria-hidden="true" className="size-4" />
                </IconButton>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

/**
 * The shadow team: a formation, a pitch, and up to three ranked shortlisted players per slot. A
 * player holds one place at a time. Players go in by dragging a magnet onto a slot or, from the
 * keyboard, with the Assign select; ranking is changed with the up and down buttons in the slot's
 * panel. Everything is saved with the shortlist, so it is in the export.
 */
export function ShadowTeam({ data }: { data: ShortlistData }) {
  const T = strings.shortlist.shadow;
  const formationId = useId();
  const formation = data.shadow?.formation ?? DEFAULT_SHADOW_FORMATION;
  const slots = shadowSlots(formation);
  const slotIds = new Set(slots.map((s) => s.slot_id));
  const [selected, setSelected] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor),
  );

  const byKey = new Map(data.entries.map((e) => [entryKey(e), e]));
  const rankedOf = (slotId: string): ShortlistEntry[] =>
    (data.shadow?.slots[slotId] ?? []).flatMap((k) => {
      const e = byKey.get(k);
      return e ? [e] : [];
    });
  const slotOfKey = new Map<string, string>();
  for (const [slot, keys] of Object.entries(data.shadow?.slots ?? {}))
    if (slotIds.has(slot)) for (const k of keys) slotOfKey.set(k, slot);

  function assign(key: string, slotId: string | null) {
    const entry = byKey.get(key);
    if (!entry) return;
    if (slotId === null) {
      shortlistStore.update((d) => removeFromShadow(d, key));
      return;
    }
    const current = data.shadow?.slots[slotId] ?? [];
    if (!current.includes(key) && current.length >= MAX_PER_SLOT) {
      notifyInfo(T.slotFull(slotName(slotId), MAX_PER_SLOT));
      return;
    }
    shortlistStore.update((d) =>
      assignShadow(
        d.shadow ? d : setShadowFormation(d, formation, shadowSlotIds(formation)),
        slotId,
        key,
      ),
    );
    setSelected(slotId);
  }

  function changeFormation(id: string) {
    shortlistStore.update((d) => setShadowFormation(d, id, shadowSlotIds(id)));
    setSelected(null);
  }

  const nameOf = (id: unknown) => byKey.get(String(id))?.name ?? 'player';
  const announcements: Announcements = {
    onDragStart: ({ active }) => T.announce.pickedUp(nameOf(active.id)),
    onDragOver: ({ active, over }) =>
      over ? T.announce.over(nameOf(active.id), slotName(String(over.id))) : undefined,
    onDragEnd: ({ active, over }) =>
      over
        ? T.announce.dropped(nameOf(active.id), slotName(String(over.id)))
        : T.announce.cancelled(nameOf(active.id)),
    onDragCancel: ({ active }) => T.announce.cancelled(nameOf(active.id)),
  };
  function onDragEnd({ active, over }: DragEndEvent) {
    if (over && slotIds.has(String(over.id))) assign(String(active.id), String(over.id));
  }

  if (data.entries.length === 0) {
    return (
      <EmptyState
        title={T.emptyTitle}
        action={
          <Link href="/" className={buttonClass('secondary', 'md')}>
            {strings.shortlist.emptyAction}
          </Link>
        }
      >
        {T.emptyBody}
      </EmptyState>
    );
  }

  const selectedSlot = slots.find((s) => s.slot_id === selected) ?? null;
  return (
    <DndContext sensors={sensors} onDragEnd={onDragEnd} accessibility={{ announcements }}>
      <div className="space-y-4" data-testid="shadow-team">
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor={formationId} className="text-base">
            {T.formationLabel}
          </label>
          <Select
            id={formationId}
            value={formation}
            onChange={(e) => changeFormation(e.target.value)}
          >
            {SHADOW_FORMATION_IDS.map((id) => (
              <option key={id} value={id}>
                {id}
              </option>
            ))}
          </Select>
          <p className="text-sm text-chalk-2">{T.formationNote}</p>
        </div>
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <Pitch>
            {slots.map((slot) => (
              <PitchSlot
                key={slot.slot_id}
                slot={slot}
                ranked={rankedOf(slot.slot_id)}
                selected={selected === slot.slot_id}
                onSelect={() => setSelected(slot.slot_id)}
              />
            ))}
          </Pitch>
          <div className="space-y-4">
            {selectedSlot ? (
              <SlotPanel
                slot={selectedSlot}
                ranked={rankedOf(selectedSlot.slot_id)}
                onMove={(key, dir) =>
                  shortlistStore.update((d) => reorderShadow(d, selectedSlot.slot_id, key, dir))
                }
                onRemove={(key) => assign(key, null)}
              />
            ) : (
              <p className="text-base text-chalk-2">{T.pickSlot}</p>
            )}
            <section aria-label={T.sourceTitle} className="space-y-1">
              <h2 className="text-lg">{T.sourceTitle}</h2>
              <ul>
                {data.entries.map((e) => (
                  <SourceItem
                    key={entryKey(e)}
                    entry={e}
                    slots={slots}
                    assignedSlot={slotOfKey.get(entryKey(e)) ?? ''}
                    onAssign={(slot) => assign(entryKey(e), slot)}
                  />
                ))}
              </ul>
            </section>
          </div>
        </div>
      </div>
    </DndContext>
  );
}
