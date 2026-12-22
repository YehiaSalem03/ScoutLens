'use client';

import { useDraggable } from '@dnd-kit/core';
import { Search } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useId, useRef } from 'react';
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

/** True when the entry plays for the selected team (names match, as the shortlist keeps no team id). */
export function isOwnPlayer(entry: Pick<ShortlistEntry, 'team_name'>, teamName: string): boolean {
  return entry.team_name !== null && entry.team_name === teamName;
}

function TrayItem({
  entry,
  slots,
  assignedSlot,
  teamName,
  onAssign,
  onAdd,
}: {
  entry: TrayEntry;
  slots: readonly LineupSlot[];
  assignedSlot: string;
  /** The selected team: a player already there cannot come in for a teammate. */
  teamName: string;
  onAssign: (slotId: string | null) => void;
  /** Set for a player who came from a link and is not on the shortlist yet. */
  onAdd?: (from: DOMRect) => void;
}) {
  const key = entryKey(entry);
  const own = isOwnPlayer(entry, teamName);
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: key,
    disabled: own,
  });
  const T = strings.squadLab;
  const reasonId = `${useId()}-own`;
  return (
    <li
      ref={setNodeRef}
      data-testid="tray-item"
      data-entry={key}
      style={
        transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` } : undefined
      }
      className={cn(
        'flex items-start gap-3 border-t border-line py-3 text-base',
        isDragging && 'relative z-10 border-transparent',
      )}
    >
      <button
        type="button"
        disabled={own}
        data-testid="tray-drag-handle"
        aria-label={T.dragHandle(entry.name)}
        className="cursor-grab touch-none rounded-token outline-none disabled:cursor-not-allowed disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-magnet-blue focus-visible:ring-offset-2 focus-visible:ring-offset-board"
        {...attributes}
        {...listeners}
      >
        {/* The magnet lifts, not the row: the row carries dnd-kit's transform. */}
        <span
          className={cn(
            'inline-flex rounded-token motion-safe:transition-transform',
            isDragging && 'scale-108 shadow-(--glow-blue)',
          )}
        >
          <GripMagnet tone="blue" size="md" />
        </span>
      </button>
      {/* Only the magnet travels: the words would sit on top of the pitch and the headings. */}
      <span className={cn('min-w-0 flex-1 space-y-1', isDragging && 'opacity-0')}>
        <span className="block">
          <span
            className={cn(
              'line-clamp-2 break-words font-medium',
              own ? 'text-chalk-2' : 'text-chalk',
            )}
            title={entry.name}
          >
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
        {own && (
          <span id={reasonId} data-testid="tray-own-reason" className="block text-sm text-chalk">
            {T.alreadyAt(teamName)}
          </span>
        )}
        <Select
          aria-label={T.assignLabel(entry.name)}
          aria-describedby={own ? reasonId : undefined}
          disabled={own}
          value={own ? '' : assignedSlot}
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
        {onAdd && (
          <Button
            variant="secondary"
            size="sm"
            aria-label={T.addToShortlist(entry.name)}
            onClick={(e) => onAdd(e.currentTarget.getBoundingClientRect())}
          >
            {T.addToShortlistShort}
          </Button>
        )}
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
  teamName,
  linkEntries = [],
  linkStatus = 'ready',
  linkFailed = 0,
  onAssign,
  onAdd,
  exampleHref,
}: {
  entries: readonly TrayEntry[];
  slots: readonly LineupSlot[];
  /** The selected team's name, to mark its own players. */
  teamName: string;
  slotOfEntry: Readonly<Record<string, string>>;
  /** Players named by the link that are not on the shortlist; they can be added from here. */
  linkEntries?: readonly TrayEntry[];
  linkStatus?: 'loading' | 'ready';
  linkFailed?: number;
  onAssign: (entryKey: string, slotId: string | null) => void;
  onAdd?: (entry: TrayEntry, from: DOMRect) => void;
  /** Where "Try an example swap" goes (the same team with `?example=1`). */
  exampleHref: string;
}) {
  const T = strings.squadLab;
  // Adding a linked player moves its row (and drops its button): focus follows to the new row.
  const rootRef = useRef<HTMLElement>(null);
  const added = useRef<string | null>(null);
  useEffect(() => {
    if (!added.current || linkEntries.some((e) => entryKey(e) === added.current)) return;
    const row = [...(rootRef.current?.querySelectorAll<HTMLElement>('[data-entry]') ?? [])].find(
      (li) => li.dataset.entry === added.current,
    );
    added.current = null;
    row?.querySelector('select')?.focus();
  });
  return (
    <section ref={rootRef} aria-label={T.trayTitle} className="space-y-1">
      <h2 className="text-lg">{T.trayTitle}</h2>
      {entries.length === 0 && linkEntries.length === 0 && linkStatus === 'ready' ? (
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
              teamName={teamName}
              onAssign={(slot) => onAssign(entryKey(e), slot)}
            />
          ))}
        </ul>
      )}
      {(linkEntries.length > 0 || linkStatus === 'loading' || linkFailed > 0) && (
        <div className="space-y-1 pt-3" data-testid="tray-from-link">
          <h3 className="text-base font-medium">{T.fromLinkTitle}</h3>
          {linkStatus === 'loading' && (
            <p role="status" className="text-sm text-chalk-2">
              {T.fromLinkLoading}
            </p>
          )}
          {linkFailed > 0 && (
            <p role="alert" className="text-sm text-chalk">
              {T.fromLinkError(linkFailed)}
            </p>
          )}
          <ul>
            {linkEntries.map((e) => (
              <TrayItem
                key={entryKey(e)}
                entry={e}
                slots={slots}
                assignedSlot={slotOfEntry[entryKey(e)] ?? ''}
                teamName={teamName}
                onAssign={(slot) => onAssign(entryKey(e), slot)}
                onAdd={(from) => {
                  added.current = entryKey(e);
                  onAdd?.(e, from);
                }}
              />
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
