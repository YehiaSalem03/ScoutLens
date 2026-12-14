'use client';

import { useDraggable } from '@dnd-kit/core';
import { Pencil, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useId, useState } from 'react';
import { IconButton } from '@/components/ui/Button';
import { Select } from '@/components/ui/Input';
import { MagnetToken, initialsOf } from '@/components/ui/MagnetToken';
import { cn } from '@/components/ui/cn';
import {
  SHORTLIST_COLUMNS,
  entryKey,
  type ShortlistColumn,
  type ShortlistEntry,
} from '@/lib/storage/shortlist-schema';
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
 * One player in a lane: a magnet that is also the drag handle (a real button, so dnd-kit's
 * keyboard sensor works), the name as a link to the profile, and two quiet icon buttons. Notes,
 * tags and the stage open in an inline editor on demand, so a lane stays a list of names. The
 * Stage select does the same move as dragging, for touch screens and assistive tech that cannot
 * drive a drag; both call the same `move`.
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
  const [editing, setEditing] = useState(false);
  const editorId = useId();
  const T = strings.shortlist;
  return (
    <li
      ref={setNodeRef}
      data-testid="shortlist-card"
      data-player-id={entry.player_id}
      style={
        transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` } : undefined
      }
      className={cn('space-y-3 rounded-ctl bg-slate p-2', isDragging && 'relative z-10 opacity-80')}
    >
      <div className="flex items-start gap-2">
        <button
          type="button"
          aria-label={T.dragHandle(entry.name)}
          data-testid="drag-handle"
          className="cursor-grab touch-none rounded-token outline-none focus-visible:ring-2 focus-visible:ring-magnet-blue focus-visible:ring-offset-2 focus-visible:ring-offset-slate"
          {...attributes}
          {...listeners}
        >
          <MagnetToken name="" initials={initialsOf(entry.name)} tone="red" size="sm" />
        </button>
        <div className="min-w-0 flex-1">
          <Link
            href={`/players/${entry.player_id}?comp=${encodeURIComponent(entry.comp_season)}`}
            title={entry.name}
            className="line-clamp-2 break-words font-medium text-chalk hover:underline"
          >
            {entry.name}
          </Link>
          <p className="text-sm text-chalk-2">
            {[
              entry.team_name,
              entry.position_group ? positionLabel(entry.position_group) : null,
              T.minutes(entry.minutes),
            ]
              .filter(Boolean)
              .join(', ')}
          </p>
          {entry.tags.length > 0 && !editing && (
            <p className="text-sm text-chalk-2">{entry.tags.join(', ')}</p>
          )}
        </div>
        <IconButton
          label={T.edit(entry.name)}
          aria-expanded={editing}
          aria-controls={editorId}
          onClick={() => setEditing((v) => !v)}
        >
          <Pencil aria-hidden="true" className="size-4" />
        </IconButton>
        <IconButton label={T.remove(entry.name)} onClick={() => actions.remove(key)}>
          <Trash2 aria-hidden="true" className="size-4" />
        </IconButton>
      </div>
      {editing && (
        <div id={editorId} className="space-y-3 border-t border-line pt-3">
          <label className="flex items-center gap-2 text-sm text-chalk-2">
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
        </div>
      )}
    </li>
  );
}
