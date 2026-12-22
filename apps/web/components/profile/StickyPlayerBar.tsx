'use client';

import { GitCompareArrows } from 'lucide-react';
import { m } from 'motion/react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { MagnetDrop } from '@/components/motion/MagnetDrop';
import { Badge } from '@/components/ui/Badge';
import { MagnetToken } from '@/components/ui/MagnetToken';
import { dur, ease } from '@/lib/motion';
import { useReducedMotion } from '@/lib/use-reduced-motion';
import type { NewEntry } from '@/lib/storage/shortlist-store';
import { strings } from '@/lib/strings';
import { AddToShortlist } from './AddToShortlist';

/** Id of the zero-height marker placed after the hero; the bar shows once it has scrolled out of view. */
export const HERO_END_ID = 'profile-hero-end';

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
  const reduced = useReducedMotion();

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
        <m.div
          role="region"
          aria-label={strings.profile.stickyLabel}
          data-reveal=""
          // Enter only: it slides down from the top edge when the hero leaves, and just goes when it returns.
          initial={reduced ? false : { y: '-100%', opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ duration: dur.base, ease: ease.out }}
          className="flex items-center gap-3 rounded-b-board border border-t-0 border-line bg-slate/95 px-3 py-2 backdrop-blur"
        >
          <MagnetDrop>
            <MagnetToken name={name} tone="red" size="sm" label="" />
          </MagnetDrop>
          <p className="min-w-0 truncate text-sm">
            <span className="font-semibold text-chalk">{name}</span>
            <span className="text-chalk-2"> · {team ?? '–'}</span>
          </p>
          <Badge className="hidden sm:inline-flex">{position}</Badge>
          <p className="hidden text-sm text-chalk-2 md:block">
            {strings.profile.stickyFacts(age, minutes)}
          </p>
          <div className="ml-auto flex items-center gap-1">
            <Link
              href={compareHref}
              aria-label={strings.profile.compareLink}
              title={strings.profile.compareLink}
              className="inline-flex size-8 items-center justify-center rounded-md hover:bg-slate-2"
            >
              <GitCompareArrows aria-hidden="true" className="size-4" />
            </Link>
            <AddToShortlist player={player} compact />
          </div>
        </m.div>
      )}
    </div>
  );
}
