'use client';

import { BookmarkCheck, BookmarkPlus } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { Button, IconButton, buttonClass } from '@/components/ui/Button';
import { notifyUndo } from '@/components/layout/toasts';
import { flyToShortlist } from '@/components/motion/fly-to-shortlist';
import { useShortcut } from '@/lib/shortcuts';
import { entryKey } from '@/lib/storage/shortlist-schema';
import {
  addEntry,
  removeEntry,
  shortlistStore,
  type NewEntry,
} from '@/lib/storage/shortlist-store';
import { useShortlist } from '@/lib/storage/use-shortlist';
import { strings } from '@/lib/strings';

/**
 * Adds the profile's player (in the season on screen) to the browser-local shortlist. Once added
 * it becomes a link to the board, so the button never offers an action that would do nothing.
 * `compact` renders icon-only controls for the sticky header; the accessible names are the same.
 * The full control also owns the `s` shortcut, which toggles the player on and off; both ways
 * confirm with an Undo toast.
 */
export function AddToShortlist({
  player,
  compact = false,
}: {
  player: NewEntry;
  compact?: boolean;
}) {
  const { data } = useShortlist();
  const key = entryKey(player);
  const present = data.entries.some((e) => entryKey(e) === key);

  // The `s` shortcut and the palette action give no event, so the flight starts from this button.
  const addRef = useRef<HTMLButtonElement>(null);
  // Adding swaps the button for a link; focus moves with it instead of falling to the page.
  const linkRef = useRef<HTMLAnchorElement>(null);
  const refocus = useRef(false);
  useEffect(() => {
    if (!present || !refocus.current) return;
    refocus.current = false;
    linkRef.current?.focus({ preventScroll: true });
  }, [present]);

  const add = () => {
    const from = addRef.current?.getBoundingClientRect();
    refocus.current = !!addRef.current && document.activeElement === addRef.current;
    shortlistStore.update((d) => addEntry(d, player));
    if (shortlistStore.getSnapshot().data.entries.some((e) => entryKey(e) === key))
      flyToShortlist(from);
    notifyUndo(strings.profile.addedToShortlist(player.name), () =>
      shortlistStore.update((d) => removeEntry(d, key)),
    );
  };
  const remove = () => {
    const removed = shortlistStore.getSnapshot().data.entries.find((e) => entryKey(e) === key);
    shortlistStore.update((d) => removeEntry(d, key));
    notifyUndo(strings.profile.removedFromShortlist(player.name), () => {
      if (removed)
        shortlistStore.update((d) =>
          d.entries.some((e) => entryKey(e) === key)
            ? d
            : { ...d, entries: [...d.entries, removed] },
        );
    });
  };
  const toggle = () => (present ? remove() : add());
  const control = present ? (
    <Link
      ref={linkRef}
      href="/shortlist"
      aria-label={compact ? strings.profile.onShortlist : undefined}
      title={compact ? strings.profile.onShortlist : undefined}
      className={
        compact ? buttonClass('ghost', 'sm', 'size-8 !p-0') : buttonClass('secondary', 'md')
      }
    >
      <BookmarkCheck aria-hidden="true" className="size-4" />
      {!compact && strings.profile.onShortlist}
    </Link>
  ) : compact ? (
    <IconButton
      ref={addRef}
      label={`${strings.profile.addToShortlist}: ${player.name}`}
      onClick={add}
    >
      <BookmarkPlus aria-hidden="true" className="size-4" />
    </IconButton>
  ) : (
    <Button
      ref={addRef}
      onClick={add}
      aria-label={`${strings.profile.addToShortlist}: ${player.name}`}
      icon={<BookmarkPlus aria-hidden="true" className="size-4" />}
    >
      {strings.profile.addToShortlist}
    </Button>
  );
  return (
    <>
      {!compact && <ShortlistShortcut run={toggle} />}
      {control}
    </>
  );
}

/** Registers `s` while the full control is on screen (the compact bar must not register it twice). */
function ShortlistShortcut({ run }: { run: () => void }) {
  useShortcut({
    keys: 's',
    label: strings.profile.shortcutShortlist,
    scope: 'profile',
    run,
  });
  return null;
}
