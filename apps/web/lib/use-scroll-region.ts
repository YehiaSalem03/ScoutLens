import { useEffect, useLayoutEffect, useState } from 'react';

/** `useLayoutEffect` warns when a client component is rendered on the server. */
const useBrowserLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/**
 * Props for a box that scrolls its content. Only while the content is larger than the box is it a
 * named tab stop, so a keyboard user can scroll it and nobody tabs through a box that does not move.
 */
export function useScrollRegion(label: string) {
  const [box, setBox] = useState<HTMLElement | null>(null);
  const [scrolls, setScrolls] = useState(false);

  useBrowserLayoutEffect(() => {
    if (!box) return;
    const measure = () =>
      setScrolls(box.scrollWidth > box.clientWidth || box.scrollHeight > box.clientHeight);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    // The box changes with the screen, its content with the rows.
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    for (const child of box.children) observer.observe(child);
    return () => observer.disconnect();
  }, [box]);

  return scrolls
    ? { ref: setBox, tabIndex: 0, role: 'group', 'aria-label': label }
    : { ref: setBox };
}
