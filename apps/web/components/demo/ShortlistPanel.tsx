'use client';

/**
 * The shortlist: the whole league as one dot a player on a board, and three filters that sweep off
 * the players they rule out. What is left is the man to replace and three covered magnets, which
 * the blind pick turns over. The dots stand for nobody: only the counts come from the data.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { cn } from '@/components/ui/cn';
import { playSound } from '@/lib/demo/sound';
import { demoStrings as S } from '@/lib/strings-demo';
import { prefersReducedMotion } from './page-elements';
import type { DemoFacts } from './types';

const L = S.shortlist;

/** The board's width over its height. */
const SHAPE = 2.45;
const CELL = 10;
/** How long the count takes to fall, and the longest a dot waits its turn to leave. */
const SWEEP_MS = 700;

/** The same shuffle every time: who leaves first is a picture, not a fact. */
function shuffled(n: number): number[] {
  const order = Array.from({ length: n }, (_, i) => i);
  let seed = 7;
  for (let i = n - 1; i > 0; i--) {
    seed = (seed * 48271) % 2147483647;
    const j = seed % (i + 1);
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return order;
}

/** A number that runs down to its new value rather than jumping there. */
function useFalling(target: number): number {
  const [shown, setShown] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    const start = from.current;
    from.current = target;
    if (start === target || prefersReducedMotion()) return setShown(target);
    const begun = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const t = Math.min(1, (now - begun) / SWEEP_MS);
      setShown(Math.round(start + (target - start) * (1 - (1 - t) ** 2)));
      if (t < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return shown;
}

export function ShortlistPanel({
  facts,
  sifted,
  onSift,
}: {
  facts: DemoFacts;
  /** How many of the three filters are on. */
  sifted: number;
  onSift: () => void;
}) {
  const counts = [facts['total'], facts['mids'], facts['young'], facts['left']].map(Number);
  const [total, , , left] = counts as [number, number, number, number];
  const count = useFalling(counts[sifted]!);
  const cols = Math.ceil(Math.sqrt(total * SHAPE));
  const rows = Math.ceil(total / cols);
  const [width, height] = [cols * CELL, rows * CELL];
  // A dot's place in the shuffle says which filter takes it off.
  const rank = useMemo(() => {
    const places = new Array<number>(total);
    shuffled(total).forEach((dot, place) => (places[dot] = place));
    return places;
  }, [total]);
  const last = sifted === 3;
  /** The four who are left come to the middle, big enough to be magnets. */
  const seat = (place: number) => ({
    x: (width * (place + 1)) / (left + 1),
    y: height * 0.45,
  });
  const filters = L.filters(facts);
  /** The first of the four is the man to replace; the others are still covered. */
  const magnetName = (place: number) =>
    place === 0 ? String(facts['name']) : S.pick.letters[place - 1]!;
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  useEffect(() => {
    // Focus moves on with the filters, when it was on them.
    const held = buttons.current.some((b) => b === document.activeElement);
    if (held) buttons.current[sifted]?.focus();
  }, [sifted]);

  return (
    <div className="space-y-3" data-testid="shortlist">
      <div className="rounded-board border-2 border-line-strong bg-slate-2 p-2">
        <p className="flex items-baseline justify-center gap-2" aria-hidden="true">
          <span data-testid="shortlist-count" className="num type-display text-3xl text-chalk">
            {count.toLocaleString('en-GB')}
          </span>
          <span className="text-base text-chalk-2">{L.players}</span>
        </p>
        <svg aria-hidden="true" viewBox={`0 0 ${width} ${height}`} className="h-auto w-full">
          {rank.map((place, dot) => {
            const stays = place < left;
            const gone = place >= counts[sifted]!;
            const home = {
              x: (dot % cols) * CELL + CELL / 2,
              y: Math.floor(dot / cols) * CELL + CELL / 2,
            };
            const at = stays && last ? seat(place) : home;
            const magnet = stays && last;
            return (
              <g
                key={dot}
                className="demo-dot"
                data-gone={gone ? '' : undefined}
                style={{
                  transform: `translate(${at.x}px, ${at.y + (gone ? CELL * 5 : 0)}px)`,
                  transitionDelay: `${(dot * 37) % (SWEEP_MS / 2)}ms`,
                }}
              >
                <circle
                  r={magnet ? height / 7 : CELL * 0.34}
                  className={cn(
                    magnet && place === 0 ? 'fill-magnet-red' : 'fill-magnet-neutral',
                    magnet && 'demo-magnet',
                  )}
                />
                {magnet && (
                  <text
                    dy="0.35em"
                    textAnchor="middle"
                    className="type-display fill-magnet-ink"
                    // A name has to fit across its magnet, a letter need not fill it.
                    fontSize={Math.min(height / 8, height / (3.2 * magnetName(place).length))}
                  >
                    {magnetName(place)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
      <ul className="grid gap-2 sm:grid-cols-3">
        {filters.map((filter, i) => (
          <li key={filter}>
            <button
              ref={(el) => {
                buttons.current[i] = el;
              }}
              type="button"
              data-sift={i + 1}
              aria-pressed={i < sifted}
              aria-disabled={i !== sifted}
              onClick={() => {
                if (i !== sifted) return;
                playSound('turn');
                onSift();
              }}
              className={cn(
                'flex min-h-11 w-full items-center gap-2 rounded-ctl border-2 px-3 py-2 text-left text-sm font-bold',
                i < sifted && 'border-line-strong bg-slate-2 text-chalk',
                i === sifted && 'border-(--handle) text-chalk hover:bg-slate-2',
                i > sifted && 'border-line text-chalk-2',
              )}
            >
              <span
                aria-hidden="true"
                className="num flex size-6 shrink-0 items-center justify-center rounded-full bg-magnet-yellow text-magnet-yellow-ink"
              >
                {i < sifted ? '✓' : i + 1}
              </span>
              {filter}
            </button>
          </li>
        ))}
      </ul>
      <p role="status" className="sr-only">
        {sifted > 0 ? L.left(counts[sifted]!) : ''}
      </p>
    </div>
  );
}
