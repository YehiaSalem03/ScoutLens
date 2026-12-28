'use client';

/**
 * The goal card over the live pitch: which goal it is open on, where it sits, and the preview it
 * plays. `hover` and `pin` are stable, so the memoised shot marks do not re-render with the card.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { toSvg, type Orientation } from '@/components/pitch/coords';
import type { HeroShot } from './hero-data';
import { PREVIEW_MS } from './pitch-marks';
import { clamp } from './usePlayback';

interface Open {
  idx: number;
  pinned: boolean;
}

export function useGoalCard({
  shots,
  orientation,
  reduced,
  root,
  svg,
}: {
  shots: readonly HeroShot[];
  orientation: Orientation;
  reduced: boolean;
  root: RefObject<HTMLDivElement | null>;
  svg: RefObject<SVGSVGElement | null>;
}) {
  const card = useRef<HTMLDivElement>(null);
  const goalRefs = useRef(new Map<number, SVGGElement>());
  // Which goal card is open, and what its preview has played.
  const [open, setOpen] = useState<Open | null>(null);
  const [preview, setPreview] = useState<{ idx: number; n: number } | null>(null);
  const [previewed, setPreviewed] = useState<readonly number[]>([]);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const focusCard = useRef(false);

  const keep = useCallback(() => clearTimeout(closeTimer.current), []);
  const later = useCallback(() => {
    clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setOpen((o) => (o && !o.pinned ? null : o)), 160);
  }, []);
  const show = useCallback(
    (idx: number) => {
      keep();
      setOpen((o) => (o?.idx === idx ? o : { idx, pinned: false }));
    },
    [keep],
  );
  const hover = useCallback(
    (idx: number | null) => (idx === null ? later() : show(idx)),
    [later, show],
  );
  const pin = useCallback(
    (idx: number) => {
      keep();
      setOpen({ idx, pinned: true });
    },
    [keep],
  );
  useEffect(() => () => clearTimeout(closeTimer.current), []);

  // Escape closes; a press anywhere outside the marks and the card closes a pinned card.
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const was = open.idx;
      setOpen(null);
      goalRefs.current.get(was)?.focus();
    };
    const press = (e: PointerEvent) => {
      if (!(e.target instanceof Element) || e.target.closest('[data-hero-mark]')) return;
      setOpen(null);
    };
    document.addEventListener('keydown', key);
    document.addEventListener('pointerdown', press);
    return () => {
      document.removeEventListener('keydown', key);
      document.removeEventListener('pointerdown', press);
    };
  }, [open]);

  // Anchor the card to the shot's real position on screen, flipped and clamped inside the pitch box.
  useLayoutEffect(() => {
    const shot = open ? shots[open.idx] : undefined;
    const box = root.current;
    const node = card.current;
    const ctm = svg.current?.getScreenCTM();
    if (!shot || !box || !node || !ctm) {
      setPos(null);
      return;
    }
    const p = toSvg(shot.x, shot.y, orientation);
    const at = new DOMPoint(p.x, p.y).matrixTransform(ctm);
    const rect = box.getBoundingClientRect();
    const x = at.x - rect.left;
    const y = at.y - rect.top;
    const w = node.offsetWidth;
    const h = node.offsetHeight;
    const below = y + 20 + h + 8 <= rect.height;
    setPos({
      left: clamp(x - w / 2, 8, Math.max(8, rect.width - w - 8)),
      top: clamp(below ? y + 20 : y - 20 - h, 8, Math.max(8, rect.height - h - 8)),
    });
  }, [open, shots, orientation]);

  useEffect(() => {
    if (open?.pinned && focusCard.current) {
      focusCard.current = false;
      card.current?.querySelector('button')?.focus();
    }
  }, [open]);

  const watch = useCallback(
    (idx: number) => {
      if (reduced) {
        setPreviewed((p) => (p.includes(idx) ? p : [...p, idx]));
        return;
      }
      setPreview((p) => ({ idx, n: (p?.n ?? 0) + 1 }));
      setTimeout(() => setPreviewed((p) => (p.includes(idx) ? p : [...p, idx])), PREVIEW_MS);
    },
    [reduced],
  );

  /** Enter or Space on a goal: pin the card and move focus to its button. */
  const openFromKeyboard = useCallback(
    (idx: number) => {
      focusCard.current = true;
      pin(idx);
    },
    [pin],
  );

  return {
    card,
    goalRefs,
    open,
    pos,
    preview,
    previewed,
    keep,
    later,
    show,
    hover,
    pin,
    openFromKeyboard,
    watch,
  };
}
