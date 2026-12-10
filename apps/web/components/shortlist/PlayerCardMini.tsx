'use client';

import { useDraggable } from '@dnd-kit/core';
import Link from 'next/link';
import {
  SHORTLIST_COLUMNS,
  entryKey,
  type ShortlistColumn,
  type ShortlistEntry,
} from '@/lib/storage/shortlist-schema';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Input';
import { positionLabel } from '@/lib/format';
import { strings } from '@/lib/strings';
import { NotesEditor } from './NotesEditor';
import { TagInput } from './TagInput';

export interface MiniActions {
  move: (key: string, column: ShortlistColumn) => void;
  remove: (key: string) => void;
  notes: (key: string, notes: string) => void;
  addTag: (key: string, tag: string) => void;
  removeTag: (key: string, tag: string) => void;
}

/**
 * One player on the board. The drag handle is a real button (dnd-kit's keyboard sensor), and the
 * "Stage" select does the same move without dragging, for touch screens and assistive tech that
 * cannot drive a drag; both call the same `move`.
 */
export function PlayerCardMini({
  entry,
  actions,
}: {
  entry: ShortlistEntry;
  actions: MiniActions;
}) {
  const key = entryKey(entry);
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: key });
  const T = strings.shortlist;
  return (
    <li
      ref={setNodeRef}
      data-testid="shortlist-card"
      data-player-id={entry.player_id}
      style={
        transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` } : undefined
      }
      className={`space-y-2 rounded-md border border-line bg-surface-raised p-3 ${isDragging ? 'relative z-10 opacity-80 shadow-lg' : ''}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <Link
            href={`/players/${entry.player_id}?comp=${encodeURIComponent(entry.comp_season)}`}
            className="font-medium text-brand-500 hover:underline"
          >
            {entry.name}
          </Link>
          <p className="text-xs text-ink-muted">
            {[
              entry.team_name,
              entry.position_group ? positionLabel(entry.position_group) : null,
              T.minutes(entry.minutes),
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        <button
          type="button"
          aria-label={T.dragHandle(entry.name)}
          data-testid="drag-handle"
          className="cursor-grab rounded border border-line px-2 py-1 text-xs text-ink-muted hover:bg-surface"
          {...attributes}
          {...listeners}
        >
          ⠿
        </button>
      </div>
      <label className="flex items-center gap-2 text-xs text-ink-muted">
        {T.moveTo}
        <Select
          value={entry.column}
          onChange={(e) => actions.move(key, e.target.value as ShortlistColumn)}
        >
          {SHORTLIST_COLUMNS.map((c) => (
            <option key={c} value={c}>
              {T.columns[c]}
            </option>
          ))}
        </Select>
      </label>
      <NotesEditor value={entry.notes} onSave={(n) => actions.notes(key, n)} />
      <TagInput
        tags={entry.tags}
        onAdd={(t) => actions.addTag(key, t)}
        onRemove={(t) => actions.removeTag(key, t)}
      />
      <Button
        variant="danger"
        size="sm"
        aria-label={T.remove(entry.name)}
        onClick={() => actions.remove(key)}
        className="text-xs"
      >
        {T.removeLabel}
      </Button>
    </li>
  );
}
