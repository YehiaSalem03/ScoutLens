'use client';

import { useRef } from 'react';
import { cn } from '@/components/ui/cn';
import { MAX_RATING } from '@/lib/storage/shortlist-schema';
import { strings } from '@/lib/strings';

const STEPS = Array.from({ length: MAX_RATING }, (_, i) => i + 1);

/**
 * A 1 to 5 rating as five pips, built as a radio group: one tab stop, arrow keys move and select,
 * Home and End jump to the ends, and Delete clears. Choosing the current rating again clears it.
 * A filled pip and an outlined one differ in fill, and the group's label spells the value out, so
 * the rating never depends on colour alone.
 */
export function RatingInput({
  value,
  onChange,
}: {
  value: number | null;
  onChange: (rating: number | null) => void;
}) {
  const T = strings.shortlist;
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  function choose(n: number) {
    onChange(n);
    refs.current[n - 1]?.focus();
  }

  function onKeyDown(e: React.KeyboardEvent, n: number) {
    const move: Record<string, number | undefined> = {
      ArrowRight: Math.min(MAX_RATING, n + 1),
      ArrowUp: Math.min(MAX_RATING, n + 1),
      ArrowLeft: Math.max(1, n - 1),
      ArrowDown: Math.max(1, n - 1),
      Home: 1,
      End: MAX_RATING,
    };
    const target = move[e.key];
    if (target !== undefined) {
      e.preventDefault();
      choose(target);
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      onChange(null);
    }
  }

  // With no rating the first pip takes the tab stop; otherwise the chosen one does.
  const stop = value ?? 1;
  return (
    <div
      role="radiogroup"
      aria-label={value === null ? T.ratingUnrated : T.ratingLabel(value)}
      data-testid="rating-input"
      className="flex items-center gap-1"
    >
      {STEPS.map((n) => {
        const checked = value === n;
        return (
          <button
            key={n}
            ref={(el) => {
              refs.current[n - 1] = el;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            aria-label={T.ratingPip(n)}
            tabIndex={n === stop ? 0 : -1}
            onClick={() => (checked ? onChange(null) : choose(n))}
            onKeyDown={(e) => onKeyDown(e, n)}
            className="grid size-6 place-items-center rounded-token outline-none focus-visible:ring-2 focus-visible:ring-magnet-blue focus-visible:ring-offset-2 focus-visible:ring-offset-slate"
          >
            <span
              aria-hidden="true"
              className={cn(
                'block size-3 rounded-full border-2',
                value !== null && n <= value
                  ? 'border-marker bg-marker'
                  : 'border-line-strong bg-transparent',
              )}
            />
          </button>
        );
      })}
    </div>
  );
}
