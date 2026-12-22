'use client';

/**
 * The shortlist lanes: four stages, cards move by drag, by keyboard, or by the Stage select.
 *
 * Keyboard design: dnd-kit's stock keyboard sensor moves a fixed number of pixels per arrow
 * press, which never lands in a column reliably. The coordinate getter below instead jumps the
 * picked-up card to the next or previous column's top-left, so one arrow press is one column and
 * the announcements (spoken by dnd-kit's live region) name the stage in words.
 */
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type KeyboardCoordinateGetter,
} from '@dnd-kit/core';
import { useState } from 'react';
import {
  SHORTLIST_COLUMNS,
  entryKey,
  type ShortlistColumn,
  type ShortlistEntry,
} from '@/lib/storage/shortlist-schema';
import { strings } from '@/lib/strings';
import { PlayerCardMini, type MiniActions } from './PlayerCardMini';

const COLUMN_SET = new Set<string>(SHORTLIST_COLUMNS);
const isColumn = (id: unknown): id is ShortlistColumn =>
  typeof id === 'string' && COLUMN_SET.has(id);

/** Arrow left/right jump a column; up/down are ignored (cards within a column are not ordered). */
export const columnKeyboardCoordinates: KeyboardCoordinateGetter = (event, { context }) => {
  if (event.code !== 'ArrowRight' && event.code !== 'ArrowLeft') return undefined;
  event.preventDefault();
  const { droppableRects, droppableContainers, collisionRect } = context;
  if (!collisionRect) return undefined;
  const columns = droppableContainers
    .getEnabled()
    .flatMap((c) => {
      const rect = droppableRects.get(c.id);
      return rect && isColumn(c.id) ? [{ id: c.id, rect }] : [];
    })
    .sort((a, b) => a.rect.left - b.rect.left);
  const centre = collisionRect.left + collisionRect.width / 2;
  const current = columns.findIndex(
    (c) => centre >= c.rect.left && centre <= c.rect.left + c.rect.width,
  );
  const next = columns[(current < 0 ? 0 : current) + (event.code === 'ArrowRight' ? 1 : -1)];
  if (!next) return undefined;
  return { x: next.rect.left + 8, y: next.rect.top + 8 };
};

function Column({
  id,
  entries,
  actions,
  drops,
}: {
  id: ShortlistColumn;
  entries: ShortlistEntry[];
  actions: MiniActions;
  drops: Readonly<Record<string, number>>;
}) {
  const { setNodeRef, isOver } = useDroppable({ id });
  const T = strings.shortlist;
  return (
    <section
      ref={setNodeRef}
      aria-labelledby={`col-${id}`}
      data-testid={`column-${id}`}
      className={`min-h-16 space-y-2 md:min-h-48 rounded-board bg-slate-2 p-3 ${isOver ? 'ring-2 ring-chalk' : ''}`}
    >
      <h2 id={`col-${id}`} className="flex items-center justify-between text-lg">
        {T.columns[id]}
        <span className="num text-base font-normal text-chalk-2">{entries.length}</span>
      </h2>
      {entries.length === 0 ? (
        <p className="text-base text-chalk-2">{T.columnEmpty}</p>
      ) : (
        <ul className="space-y-2">
          {entries.map((e) => (
            <PlayerCardMini
              key={entryKey(e)}
              layoutId={`${entryKey(e)}:${drops[entryKey(e)] ?? 0}`}
              entry={e}
              actions={actions}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

export function Board({
  entries,
  actions,
}: {
  entries: readonly ShortlistEntry[];
  actions: MiniActions;
}) {
  const sensors = useSensors(
    // A small distance so a click on the link or the select is never taken for a drag.
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: columnKeyboardCoordinates }),
  );
  const byKey = new Map(entries.map((e) => [entryKey(e), e]));
  const T = strings.shortlist;
  const nameOf = (id: unknown) => byKey.get(String(id))?.name ?? 'player';
  const columnOf = (id: unknown): string => (isColumn(id) ? (T.columns[id] ?? id) : '');

  const announcements: Announcements = {
    onDragStart: ({ active }) =>
      T.announce.pickedUp(nameOf(active.id), columnOf(byKey.get(String(active.id))?.column)),
    onDragOver: ({ active, over }) =>
      over ? T.announce.over(nameOf(active.id), columnOf(over.id)) : undefined,
    onDragEnd: ({ active, over }) =>
      over
        ? T.announce.dropped(nameOf(active.id), columnOf(over.id))
        : T.announce.cancelled(nameOf(active.id)),
    onDragCancel: ({ active }) => T.announce.cancelled(nameOf(active.id)),
  };

  // A card moved from its Stage select slides to the new lane. A dropped one is already there, so
  // it gets a new layout id; otherwise it would jump back and slide from where it was picked up.
  const [drops, setDrops] = useState<Record<string, number>>({});

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || !isColumn(over.id)) return;
    const key = String(active.id);
    if (byKey.get(key)?.column !== over.id) setDrops((d) => ({ ...d, [key]: (d[key] ?? 0) + 1 }));
    actions.move(key, over.id);
  }

  return (
    <DndContext sensors={sensors} onDragEnd={onDragEnd} accessibility={{ announcements }}>
      <div aria-label={T.boardLabel} className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {SHORTLIST_COLUMNS.map((c) => (
          <Column
            key={c}
            id={c}
            entries={entries.filter((e) => e.column === c)}
            actions={actions}
            drops={drops}
          />
        ))}
      </div>
    </DndContext>
  );
}
