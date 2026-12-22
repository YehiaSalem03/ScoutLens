'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from './cn';

/** A tiny empty pitch with one magnet waiting to be placed. Draws in the surrounding text colour. */
function BoardGlyph() {
  return (
    <svg aria-hidden="true" viewBox="0 0 48 32" className="h-8 w-12 text-chalk-2" fill="none">
      <rect x="1" y="1" width="46" height="30" rx="4" stroke="currentColor" strokeWidth="1.5" />
      <path d="M24 1v30" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="24" cy="16" r="5" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="35" cy="10" r="3" stroke="currentColor" strokeWidth="1.5" strokeDasharray="2 2" />
    </svg>
  );
}

/**
 * The empty board with its waiting magnet, which bobs while the board is on screen. With `miss`, a
 * second magnet aims for the open spot, misses and rolls off, once.
 */
function BoardArt({ miss }: { miss: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [onScreen, setOnScreen] = useState(false);
  useEffect(() => {
    if (!ref.current || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => setOnScreen(!!entry?.isIntersecting));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={ref} className="relative mb-2 w-60">
      <img src="/empty-board.svg" alt="" width={240} height={160} className="h-auto w-full" />
      <svg
        aria-hidden="true"
        viewBox="0 0 240 160"
        className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
      >
        <circle className={onScreen ? 'sl-bob' : undefined} cx="76" cy="80" r="15" fill="#E95A57" />
        {miss && (
          <g className="sl-miss">
            <circle cx="164" cy="80" r="15" fill="#4D8FF5" />
            <circle cx="170" cy="74" r="3" fill="#fff" fillOpacity="0.7" />
          </g>
        )}
      </svg>
    </div>
  );
}

/**
 * Says why there is nothing to show and, when there is something to do about it, offers it. A
 * blank panel is indistinguishable from a broken one, so every empty card and empty result list
 * goes through here with a reason (`empty_reason`). `art="board"` swaps the small glyph for the
 * full empty-board illustration; `art="miss"` adds the magnet that rolls off it (not-found pages).
 */
export function EmptyState({
  title,
  children,
  action,
  art = 'glyph',
  className,
}: {
  title?: string;
  children: ReactNode;
  action?: ReactNode;
  art?: 'glyph' | 'board' | 'miss';
  className?: string;
}) {
  return (
    <div
      role="status"
      className={cn(
        'flex flex-col items-center gap-2 rounded-board border border-dashed border-line-strong px-4 py-8 text-center',
        className,
      )}
    >
      {art === 'glyph' ? <BoardGlyph /> : <BoardArt miss={art === 'miss'} />}
      {title && <p className="text-lg font-semibold text-chalk">{title}</p>}
      <p className="max-w-prose text-base text-chalk-2">{children}</p>
      {action ? <div className="mt-1 flex flex-wrap justify-center gap-2">{action}</div> : null}
    </div>
  );
}
