'use client';

/**
 * The palette is not part of any page's first load: it arrives when first asked for. The pieces the
 * shell's other overlays need for the same thing live here too.
 */
import { useEffect, useRef, useState, type ComponentProps, type ComponentType } from 'react';
import { flushSync } from 'react-dom';
import { notifyError } from '@/components/layout/toasts';
import type { CommandPalette } from './CommandPalette';

/** One import shared by every caller; a failure is forgotten, so the next call loads again. */
export function onDemand<T>(load: () => Promise<T>): () => Promise<T> {
  let loaded: Promise<T> | null = null;
  return () =>
    (loaded ??= load().catch((error: unknown) => {
      loaded = null;
      throw error;
    }));
}

/**
 * Puts focus back where an overlay was asked for. A dialog returns focus to whatever had it when it
 * opened, and a slow load leaves time for it to move. Something inside a closing menu or dialog is
 * about to go, so it is left alone.
 */
export function restoreFocus(target: Element | null): void {
  if (!(target instanceof HTMLElement) || !target.isConnected) return;
  if (target.closest('[role="menu"][data-state="closed"], [role="dialog"][data-state="closed"]'))
    return;
  if (target !== document.activeElement) target.focus({ preventScroll: true });
}

/** The component behind an overlay, fetched the first time `open` is true and kept from then on. */
export function useOnDemand<P>(
  open: boolean,
  onOpenChange: (open: boolean) => void,
  load: () => Promise<ComponentType<P>>,
): ComponentType<P> | null {
  const [Loaded, setLoaded] = useState<ComponentType<P> | null>(null);
  useEffect(() => {
    if (!open || Loaded) return;
    const opener = document.activeElement;
    let wanted = true;
    load().then(
      (component) => {
        if (!wanted) return;
        restoreFocus(opener);
        // Mounted and focused in one go, so no key press can fall between the two.
        flushSync(() => setLoaded(() => component));
      },
      () => {
        if (!wanted) return;
        onOpenChange(false);
        notifyError();
      },
    );
    return () => {
      wanted = false;
    };
  }, [open, Loaded, load, onOpenChange]);
  return Loaded;
}

const loadModule = onDemand(() => import('./CommandPalette'));
const loadPalette = () => loadModule().then((m) => m.CommandPalette);

export function preloadCommandPalette(): void {
  loadModule().catch(() => undefined);
}

type Props = Omit<ComponentProps<typeof CommandPalette>, 'initialText'>;

export function CommandPaletteLoader(props: Props) {
  const { open, onOpenChange } = props;
  const Palette = useOnDemand(open, onOpenChange, loadPalette);
  const typed = useRef('');

  useEffect(() => {
    if (!open) typed.current = '';
  }, [open]);

  // Until the palette is there, what is typed is kept for it instead of reaching the page.
  useEffect(() => {
    if (!open || Palette) return;
    const keep = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Escape') onOpenChange(false);
      else if (e.key === 'Backspace') typed.current = typed.current.slice(0, -1);
      else if (e.key.length === 1) typed.current += e.key;
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', keep, true);
    return () => window.removeEventListener('keydown', keep, true);
  }, [open, Palette, onOpenChange]);

  return Palette ? <Palette {...props} initialText={typed.current} /> : null;
}
