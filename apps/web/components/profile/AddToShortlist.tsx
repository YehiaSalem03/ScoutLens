'use client';

import Link from 'next/link';
import { toast } from 'sonner';
import { entryKey } from '@/lib/storage/shortlist-schema';
import { addEntry, shortlistStore, type NewEntry } from '@/lib/storage/shortlist-store';
import { useShortlist } from '@/lib/storage/use-shortlist';
import { strings } from '@/lib/strings';

/**
 * Adds the profile's player (in the season on screen) to the browser-local shortlist. Once added
 * it becomes a link to the board, so the button never offers an action that would do nothing.
 */
export function AddToShortlist({ player }: { player: NewEntry }) {
  const { data } = useShortlist();
  const present = data.entries.some((e) => entryKey(e) === entryKey(player));
  if (present) {
    return (
      <Link
        href="/shortlist"
        className="rounded-md border border-brand-500/60 px-3 py-1.5 text-sm text-brand-500 hover:bg-surface-raised"
      >
        {strings.profile.onShortlist}
      </Link>
    );
  }
  return (
    <button
      type="button"
      onClick={() => {
        shortlistStore.update((d) => addEntry(d, player));
        toast.success(strings.profile.addedToShortlist(player.name));
      }}
      aria-label={`${strings.profile.addToShortlist}: ${player.name}`}
      className="rounded-md border border-line px-3 py-1.5 text-sm hover:bg-surface-raised"
    >
      {strings.profile.addToShortlist}
    </button>
  );
}
