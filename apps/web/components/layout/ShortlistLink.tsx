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
      data-shortlist-target=""
      className="relative inline-flex size-8 items-center justify-center rounded-ctl text-chalk hover:bg-slate-2"
    >
      <Bookmark aria-hidden="true" className="size-5" />
      {n > 0 && (
        <span
          aria-hidden="true"
          data-testid="shortlist-count"
          className="absolute -right-1 -top-1 min-w-4 rounded-full bg-marker px-1 text-center text-sm font-semibold leading-4 text-marker-ink tabular-nums"
        >
          {n}
        </span>
      )}
    </Link>
  );
}
