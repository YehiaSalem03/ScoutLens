'use client';

import { Menu, X } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import { IconButton } from '@/components/ui/Button';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { strings } from '@/lib/strings';
import { NavLinks } from './NavLinks';

/**
 * Below `md` the sidebar does not exist; this menu button opens the same links in a slide-in
 * drawer. It closes on navigation, on Escape and on a tap outside, and gives focus back to the
 * button, so a keyboard or screen-reader user never loses their place.
 */
export function MobileNav() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const panelId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <div className="md:hidden">
      <IconButton
        ref={buttonRef}
        label={strings.shell.openMenu}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen(true)}
      >
        <Menu aria-hidden="true" className="size-5" />
      </IconButton>
      {open && (
        <div className="fixed inset-0 z-50">
          <div
            aria-hidden="true"
            data-testid="drawer-backdrop"
            className="absolute inset-0 bg-canvas/80 backdrop-blur-sm"
            onClick={() => setOpen(false)}
          />
          <div
            id={panelId}
            role="dialog"
            aria-modal="true"
            aria-label={strings.shell.menuTitle}
            className="absolute inset-y-0 left-0 flex w-64 max-w-[85vw] flex-col gap-4 border-r border-line bg-surface p-4 shadow-xl"
          >
            <div className="flex items-start justify-between">
              <div>
                <p className="text-lg font-semibold text-brand-500">{strings.appName}</p>
                <p className="text-xs text-ink-muted">{strings.tagline}</p>
              </div>
              <IconButton
                ref={closeRef}
                label={strings.shell.closeMenu}
                onClick={() => setOpen(false)}
              >
                <X aria-hidden="true" className="size-5" />
              </IconButton>
            </div>
            <NavLinks onNavigate={() => setOpen(false)} />
            <ThemeToggle className="mt-auto self-start sm:hidden" />
          </div>
        </div>
      )}
    </div>
  );
}
