import type { Announcements } from '@dnd-kit/core';

interface SlotAnnounceText {
  pickedUp: (name: string) => string;
  over: (name: string, slot: string) => string;
  dropped: (name: string, slot: string) => string;
  cancelled: (name: string) => string;
}

/** What the screen reader hears while a shortlisted player is dragged onto a formation slot. */
export function slotAnnouncements(
  text: SlotAnnounceText,
  byKey: ReadonlyMap<string, { name: string }>,
  slotLabel: (slotId: string) => string,
): Announcements {
  const nameOf = (id: unknown) => byKey.get(String(id))?.name ?? 'player';
  return {
    onDragStart: ({ active }) => text.pickedUp(nameOf(active.id)),
    onDragOver: ({ active, over }) =>
      over ? text.over(nameOf(active.id), slotLabel(String(over.id))) : undefined,
    onDragEnd: ({ active, over }) =>
      over
        ? text.dropped(nameOf(active.id), slotLabel(String(over.id)))
        : text.cancelled(nameOf(active.id)),
    onDragCancel: ({ active }) => text.cancelled(nameOf(active.id)),
  };
}
