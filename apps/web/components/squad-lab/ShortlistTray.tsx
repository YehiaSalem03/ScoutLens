'use client';

import { useDraggable } from '@dnd-kit/core';
import Link from 'next/link';
import { EmptyState } from '@/components/ui/EmptyState';
import type { LineupSlot } from '@/lib/api';
import { entryKey, type ShortlistEntry } from '@/lib/storage/shortlist-schema';
import { compLabel, slotName } from '@/lib/format';
import { strings } from '@/lib/strings';

function TrayItem({
  entry,
  slots,
  assignedSlot,
  onAssign,
}: {
  entry: ShortlistEntry;
  slots: readonly LineupSlot[];
  assignedSlot: string;
  onAssign: (slotId: string | null) => void;
}) {
  const key = entryKey(entry);
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: key });
  const T = strings.squadLab;
  return (
    <li
      ref={setNodeRef}
      data-testid="tray-item"
      className={`flex items-center gap-2 rounded-md border border-line bg-surface p-2 text-sm ${isDragging ? 'opacity-60' : ''}`}
    >
      <button
        type="button"
        data-testid="tray-drag-handle"
        aria-label={T.dragHandle(entry.name)}
        className="cursor-grab rounded px-1 text-ink-muted outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
        {...attributes}
        {...listeners}
      >
        ::
      </button>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{entry.name}</span>
        <span className="block truncate text-xs text-ink-muted">{entry.team_name ?? compLabel(entry.comp_season)}</span>
      </span>
      <select
        aria-label={T.assignLabel(entry.name)}
        value={assignedSlot}
        onChange={(e) => onAssign(e.target.value === '' ? null : e.target.value)}
        className="rounded-md border border-line bg-surface px-1.5 py-1 text-xs"
      >
        <option value="">{assignedSlot === '' ? T.assignPlaceholder : T.unassign}</option>
        {slots.map((s) => (
          <option key={s.slot_id} value={s.slot_id}>
            {slotName(s.slot_id)}
            {s.player ? ` (${s.player.name})` : ''}
          </option>
        ))}
      </select>
    </li>
  );
}

/**
 * The shortlist as a source of incoming players. The select is the keyboard (and screen-reader)
 * alternative to dragging, as in the shortlist board: dragging a card onto a slot and choosing the
 * slot from the list do the same thing.
 */
export function ShortlistTray({
  entries,
  slots,
  slotOfEntry,
  onAssign,
}: {
  entries: readonly ShortlistEntry[];
  slots: readonly LineupSlot[];
  slotOfEntry: Readonly<Record<string, string>>;
  onAssign: (entryKey: string, slotId: string | null) => void;
}) {
  const T = strings.squadLab;
  return (
    <section aria-label={T.trayTitle} className="space-y-2">
      <h2 className="font-medium">{T.trayTitle}</h2>
      {entries.length === 0 ? (
        <EmptyState
          title={T.trayEmptyTitle}
          action={
            <Link href="/" className="rounded-md border border-line px-3 py-1.5 text-sm text-brand-500 hover:bg-surface-raised">
              {T.trayEmptyAction}
            </Link>
          }
        >
          {T.trayEmptyBody}
        </EmptyState>
      ) : (
        <ul className="space-y-2">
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
