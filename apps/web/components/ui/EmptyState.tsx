import type { ReactNode } from 'react';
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
 * Says why there is nothing to show and, when there is something to do about it, offers it. A
 * blank panel is indistinguishable from a broken one, so every empty card and empty result list
 * goes through here with a reason (`empty_reason`). `art="board"` swaps the small glyph for the
 * full empty-board illustration (used on not-found pages).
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
  art?: 'glyph' | 'board';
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
      {art === 'board' ? (
        <img src="/empty-board.svg" alt="" width={240} height={160} className="mb-2 h-auto w-60" />
      ) : (
        <BoardGlyph />
      )}
      {title && <p className="text-lg font-semibold text-chalk">{title}</p>}
      <p className="max-w-prose text-base text-chalk-2">{children}</p>
      {action ? <div className="mt-1 flex flex-wrap justify-center gap-2">{action}</div> : null}
    </div>
  );
}
