import { useEffect, useState } from 'react';

/**
 * True once the page has scrolled past `threshold` px. One passive listener, and state only changes
 * when the answer does, so scrolling never re-renders the caller.
 */
export function useScrolled(threshold = 4): boolean {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const read = () => setScrolled(window.scrollY > threshold);
    read();
    window.addEventListener('scroll', read, { passive: true });
    return () => window.removeEventListener('scroll', read);
  }, [threshold]);
  return scrolled;
}
