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
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type ReactNode,
  type SVGAttributes,
} from 'react';
import type { ViewBox } from './coords';
import { CHART_TOOLTIP_CLASS } from '@/lib/chart-theme';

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

/** Space kept between a tooltip and the edge of the card it sits in, in px. */
const EDGE_GAP = 4;

/**
 * Positions the tooltip over the drawing; `box` is the SVG view box the anchor lives in. After it
 * is laid out, it is shifted in px so its whole width stays inside the element it is positioned
 * against: a percentage clamp cannot know how wide the text is, and a mark near either edge used
 * to push the tooltip out of the card, where the card's overflow cut it off.
 */
export function MarkTooltip({ tip, box }: { tip: Tip | null; box: ViewBox }): ReactNode {
  const ref = useRef<HTMLDivElement>(null);
  const [shift, setShift] = useState(0);
  const anchorPct = tip ? ((tip.x - box.minX) / box.width) * 100 : 0;
  useLayoutEffect(() => {
    const el = ref.current;
    const parent = el?.offsetParent;
    if (!el || !(parent instanceof HTMLElement) || parent.clientWidth === 0) {
      setShift(0);
      return;
    }
    const half = el.offsetWidth / 2;
    const anchor = (anchorPct / 100) * parent.clientWidth;
    const min = half + EDGE_GAP;
    const max = parent.clientWidth - half - EDGE_GAP;
    const placed = max < min ? parent.clientWidth / 2 : Math.min(max, Math.max(min, anchor));
    setShift(placed - anchor);
  }, [tip, anchorPct]);
  if (!tip) return null;
  const left = anchorPct;
  const top = ((tip.y - box.minY) / box.height) * 100;
  // Flip below the mark near the top edge so the text is never cut off by the card.
  const below = top < 18;
  return (
    <div
      ref={ref}
      role="tooltip"
      className={`pointer-events-none absolute z-10 w-max max-w-56 ${CHART_TOOLTIP_CLASS}`}
      style={{
        left: `calc(${left}% + ${shift}px)`,
        top: `${top}%`,
        transform: below ? 'translate(-50%, 12px)' : 'translate(-50%, calc(-100% - 8px))',
      }}
    >
      {tip.text}
    </div>
  );
}
