'use client';

import { BookmarkCheck, BookmarkPlus } from 'lucide-react';
import Link from 'next/link';
import { toast } from 'sonner';
import { Button, IconButton, buttonClass } from '@/components/ui/Button';
import { entryKey } from '@/lib/storage/shortlist-schema';
import { addEntry, shortlistStore, type NewEntry } from '@/lib/storage/shortlist-store';
import { useShortlist } from '@/lib/storage/use-shortlist';
import { strings } from '@/lib/strings';

/**
 * Adds the profile's player (in the season on screen) to the browser-local shortlist. Once added
 * it becomes a link to the board, so the button never offers an action that would do nothing.
 * `compact` renders icon-only controls for the sticky header; the accessible names are the same.
 */
export function AddToShortlist({
  player,
  compact = false,
}: {
  player: NewEntry;
  compact?: boolean;
}) {
  const { data } = useShortlist();
  const present = data.entries.some((e) => entryKey(e) === entryKey(player));
  if (present) {
    return (
      <Link
        href="/shortlist"
        aria-label={compact ? strings.profile.onShortlist : undefined}
        title={compact ? strings.profile.onShortlist : undefined}
        className={
          compact
            ? buttonClass('ghost', 'sm', 'size-8 !p-0 text-brand-500')
            : buttonClass('secondary', 'md', 'text-brand-500')
        }
      >
        <BookmarkCheck aria-hidden="true" className="size-4" />
        {!compact && strings.profile.onShortlist}
      </Link>
    );
  }
  const add = () => {
    shortlistStore.update((d) => addEntry(d, player));
    toast.success(strings.profile.addedToShortlist(player.name));
  };
  const label = `${strings.profile.addToShortlist}: ${player.name}`;
  if (compact) {
    return (
      <IconButton label={label} onClick={add}>
        <BookmarkPlus aria-hidden="true" className="size-4" />
      </IconButton>
    );
  }
  return (
    <Button
      onClick={add}
      aria-label={label}
      icon={<BookmarkPlus aria-hidden="true" className="size-4" />}
    >
      {strings.profile.addToShortlist}
    </Button>
  );
}
