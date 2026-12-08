'use client';

import { Bookmark } from 'lucide-react';
import Link from 'next/link';
import { useShortlist } from '@/lib/storage/use-shortlist';
import { strings } from '@/lib/strings';

/** Shortlist shortcut with a live count. The server snapshot is empty, so the count appears after hydration. */
export function ShortlistLink() {
  const n = useShortlist().data.entries.length;
  return (
    <Link
      href="/shortlist"
      aria-label={strings.shell.shortlistLink(n)}
      title={strings.nav.shortlist}
      className="relative inline-flex size-8 items-center justify-center rounded-md text-ink hover:bg-surface-raised"
    >
      <Bookmark aria-hidden="true" className="size-5" />
      {n > 0 && (
        <span
          aria-hidden="true"
          data-testid="shortlist-count"
          className="absolute -right-1 -top-1 min-w-4 rounded-full bg-brand-500 px-1 text-center text-[10px] font-semibold leading-4 text-on-brand tabular-nums"
        >
          {n}
        </span>
      )}
    </Link>
  );
}
