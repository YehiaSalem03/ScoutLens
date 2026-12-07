'use client';

/**
 * Shared behaviour of every drawn mark: a roving tab stop, arrow-key movement, and a tooltip
 * that appears on hover and on focus.
 *
 * Design position: a season of passes is 300 marks; making each one a tab stop would trap a
 * keyboard user for 300 presses. Exactly one mark is tabbable (roving tabindex) and the arrow
 * keys, Home and End move between marks. The tooltip is an HTML element placed by percentage of
 * the view box, not an SVG node, so it is never clipped by the drawing and a test can find it by
 * role. Meaning never rides on hover alone: each mark also has an aria-label.
 */
import {
  useCallback,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type ReactNode,
  type SVGAttributes,
} from 'react';
import type { ViewBox } from './coords';

export interface Tip {
  /** Anchor in SVG user units (already oriented). */
  x: number;
  y: number;
  text: string;
}

const NAV_KEYS = new Set(['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End']);

export interface MarkProps {
  tabIndex: number;
  'data-mark': '';
  role: 'graphics-symbol';
  'aria-label': string;
  onFocus: (e: FocusEvent<SVGElement>) => void;
  onBlur: () => void;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
}

export function useMarks() {
  const [current, setCurrent] = useState(0);
  const [tip, setTip] = useState<Tip | null>(null);

  const markProps = useCallback(
    (index: number, anchor: { x: number; y: number }, text: string): MarkProps => ({
      tabIndex: index === current ? 0 : -1,
      'data-mark': '',
      role: 'graphics-symbol',
      'aria-label': text,
      onFocus: () => {
        setCurrent(index);
        setTip({ ...anchor, text });
      },
      onBlur: () => setTip(null),
      onMouseEnter: () => setTip({ ...anchor, text }),
      onMouseLeave: () => setTip(null),
    }),
    [current],
  );

  const onKeyDown = useCallback((e: KeyboardEvent<SVGElement>) => {
    if (e.key === 'Escape') {
      setTip(null);
      return;
    }
    if (!NAV_KEYS.has(e.key)) return;
    const marks = Array.from(e.currentTarget.querySelectorAll<SVGElement>('[data-mark]'));
    const at = marks.findIndex((m) => m === e.target || m.contains(e.target as Node));
    if (at < 0 || marks.length === 0) return;
    const next =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? marks.length - 1
          : e.key === 'ArrowRight' || e.key === 'ArrowDown'
            ? Math.min(marks.length - 1, at + 1)
            : Math.max(0, at - 1);
    e.preventDefault();
    marks[next]?.focus();
  }, []);

  const svgProps: Pick<SVGAttributes<SVGSVGElement>, 'onKeyDown'> = {
    onKeyDown: onKeyDown as SVGAttributes<SVGSVGElement>['onKeyDown'],
  };

  return { tip, markProps, svgProps };
}

/** Positions the tooltip over the drawing; `box` is the SVG view box the anchor lives in. */
export function MarkTooltip({ tip, box }: { tip: Tip | null; box: ViewBox }): ReactNode {
  if (!tip) return null;
  const left = ((tip.x - box.minX) / box.width) * 100;
  const top = ((tip.y - box.minY) / box.height) * 100;
  // Flip below the mark near the top edge so the text is never cut off by the card.
  const below = top < 18;
  return (
    <div
      role="tooltip"
      className="pointer-events-none absolute z-10 max-w-56 rounded-md border border-line bg-surface-raised px-2 py-1 text-xs text-ink shadow-lg"
      style={{
        left: `${Math.min(88, Math.max(12, left))}%`,
        top: `${top}%`,
        transform: below ? 'translate(-50%, 12px)' : 'translate(-50%, calc(-100% - 8px))',
      }}
    >
      {tip.text}
    </div>
  );
}
