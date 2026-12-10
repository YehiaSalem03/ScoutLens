'use client';

import { GitCompareArrows } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Badge } from '@/components/ui/Badge';
import type { NewEntry } from '@/lib/storage/shortlist-store';
import { strings } from '@/lib/strings';
import { AddToShortlist } from './AddToShortlist';

/** Id of the zero-height marker placed after the hero; the bar shows once it has scrolled out of view. */
export const HERO_END_ID = 'profile-hero-end';

function initials(name: string): string {
  const parts = name.split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? [parts[0], parts[parts.length - 1]] : [parts[0]];
  return letters
    .map((p) => p?.[0] ?? '')
    .join('')
    .toUpperCase();
}

/**
 * Compact header that sticks to the top once the hero has scrolled away: initials avatar, name,
 * team, position, age, minutes and the actions as icon buttons. It is not rendered while the hero
 * is on screen (no duplicate controls for a screen reader), and it is a zero-height sticky
 * wrapper so showing it never shifts the page.
 */
export function StickyPlayerBar({
  name,
  team,
  position,
  age,
  minutes,
  compareHref,
  player,
}: {
  name: string;
  team: string | null;
  position: string;
  age: string;
  minutes: number;
  compareHref: string;
  player: NewEntry;
}) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const marker = document.getElementById(HERO_END_ID);
    if (!marker || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry) return;
      setVisible(!entry.isIntersecting && entry.boundingClientRect.top < 0);
    });
    observer.observe(marker);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="sticky top-0 z-30 h-0 print:hidden">
      {visible && (
        <div
          role="region"
          aria-label={strings.profile.stickyLabel}
          className="flex items-center gap-3 rounded-b-lg border border-t-0 border-line bg-surface/95 px-3 py-2 shadow-md backdrop-blur"
        >
          <span
            aria-hidden="true"
            className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-500/15 text-xs font-semibold text-brand-500"
          >
            {initials(name)}
          </span>
          <p className="min-w-0 truncate text-sm">
            <span className="font-semibold text-ink">{name}</span>
            <span className="text-ink-muted"> · {team ?? '–'}</span>
          </p>
          <Badge className="hidden sm:inline-flex">{position}</Badge>
          <p className="hidden text-xs text-ink-muted md:block">
            {strings.profile.stickyFacts(age, minutes)}
          </p>
          <div className="ml-auto flex items-center gap-1">
            <Link
              href={compareHref}
              aria-label={strings.profile.compareLink}
              title={strings.profile.compareLink}
              className="inline-flex size-8 items-center justify-center rounded-md hover:bg-surface-raised"
            >
              <GitCompareArrows aria-hidden="true" className="size-4" />
            </Link>
            <AddToShortlist player={player} compact />
          </div>
        </div>
      )}
    </div>
  );
}
