'use client';

import { useEffect } from 'react';

/**
 * Puts the light print palette on the page while the report is open, so the screen preview is
 * what the PDF contains. (`@media print` already switches the palette for printing itself; this
 * only covers looking at it on screen.) Restores the dark theme on leave.
 */
export function ForceLightTheme() {
  useEffect(() => {
    const root = document.documentElement;
    const wasDark = root.classList.contains('dark');
    root.classList.remove('dark');
    root.classList.add('print');
    return () => {
      root.classList.remove('print');
      if (wasDark) root.classList.add('dark');
    };
  }, []);
  return null;
}
