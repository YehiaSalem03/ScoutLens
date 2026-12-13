'use client';

import { useEffect, useState } from 'react';

/**
 * True once the element is within 200px of the viewport, and stays true. Without
 * IntersectionObserver (or the element) there is nothing to wait for, so it turns true at once.
 */
export function useSeen(elementId: string): boolean {
  const [seen, setSeen] = useState(false);

  useEffect(() => {
    const element = document.getElementById(elementId);
    if (typeof IntersectionObserver === 'undefined' || !element) {
      setSeen(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        setSeen(true);
        observer.disconnect();
      },
      { rootMargin: '200px' },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [elementId]);

  return seen;
}
