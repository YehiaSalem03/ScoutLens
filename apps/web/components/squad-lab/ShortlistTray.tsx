'use client';

import { useDraggable } from '@dnd-kit/core';
import { Search } from 'lucide-react';
import Link from 'next/link';
import { Button, buttonClass } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input, Select } from '@/components/ui/Input';
import { GripMagnet } from '@/components/ui/GripMagnet';
import { cn } from '@/components/ui/cn';
import type { LineupSlot } from '@/lib/api';
import { entryKey, type ShortlistEntry } from '@/lib/storage/shortlist-schema';
import { displayName, positionLabel, slotName } from '@/lib/format';
import { strings } from '@/lib/strings';

/** A shortlist entry, or the sample player of `?example=1` (never saved to the shortlist). */
export type TrayEntry = ShortlistEntry & { example?: boolean };

function TrayItem({
  entry,
  slots,
  assignedSlot,
  onAssign,
}: {
  entry: TrayEntry;
  slots: readonly LineupSlot[];
  assignedSlot: string;
  onAssign: (slotId: string | null) => void;
}) {
  const key = entryKey(entry);
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: key });
  const T = strings.squadLab;
  return (
    <li
      ref={setNodeRef}
      data-testid="tray-item"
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
        data-testid="tray-drag-handle"
        aria-label={T.dragHandle(entry.name)}
        className="cursor-grab touch-none rounded-token outline-none focus-visible:ring-2 focus-visible:ring-magnet-blue focus-visible:ring-offset-2 focus-visible:ring-offset-board"
        {...attributes}
        {...listeners}
      >
        <GripMagnet tone="blue" size="md" />
      </button>
      <span className="min-w-0 flex-1 space-y-1">
        <span className="block">
          <span className="line-clamp-2 break-words font-medium text-chalk" title={entry.name}>
            {entry.name}
          </span>
          <span className="block text-sm text-chalk-2">
            {[
              entry.example ? T.exampleTag : null,
              entry.team_name,
              entry.position_group ? positionLabel(entry.position_group) : null,
              strings.shortlist.minutes(entry.minutes),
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
              {s.player ? ` (${displayName(s.player)})` : ''}
            </option>
          ))}
        </Select>
      </span>
    </li>
  );
}

/**
 * The shortlist as a source of incoming players, one blue magnet each. The select is the keyboard
 * (and screen-reader) alternative to dragging, as in the shortlist board: dragging a magnet onto a
 * slot and choosing the slot from the list do the same thing.
 */
export function ShortlistTray({
  entries,
  slots,
  slotOfEntry,
  onAssign,
  exampleHref,
}: {
  entries: readonly TrayEntry[];
  slots: readonly LineupSlot[];
  slotOfEntry: Readonly<Record<string, string>>;
  onAssign: (entryKey: string, slotId: string | null) => void;
  /** Where "Try an example swap" goes (the same team with `?example=1`). */
  exampleHref: string;
}) {
  const T = strings.squadLab;
  return (
    <section aria-label={T.trayTitle} className="space-y-1">
      <h2 className="text-lg">{T.trayTitle}</h2>
      {entries.length === 0 ? (
        <EmptyState
          title={T.trayEmptyTitle}
          action={
            <div className="flex w-full max-w-xs flex-col items-stretch gap-2">
              <form action="/" method="get" role="search" className="flex items-center gap-2">
                <label className="min-w-0 flex-1">
                  <span className="sr-only">{T.traySearchLabel}</span>
                  <Input type="search" name="q" required placeholder={T.traySearchPlaceholder} />
                </label>
                <input type="hidden" name="minMinutes" value="0" />
                <Button
                  type="submit"
                  variant="primary"
                  icon={<Search aria-hidden="true" className="size-4" />}
                >
                  {T.traySearchAction}
                </Button>
              </form>
              <Link href={exampleHref} className={buttonClass('secondary', 'md')}>
                {T.exampleAction}
              </Link>
            </div>
          }
        >
          {T.trayEmptyBody}
        </EmptyState>
      ) : (
        <ul>
          {entries.map((e) => (
            <TrayItem
              key={entryKey(e)}
              entry={e}
              slots={slots}
              assignedSlot={slotOfEntry[entryKey(e)] ?? ''}
              onAssign={(slot) => onAssign(entryKey(e), slot)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
