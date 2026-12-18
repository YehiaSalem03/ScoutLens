'use client';

import { Menu, X } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { IconButton } from '@/components/ui/Button';
import { Dialog, DialogClose } from '@/components/ui/Dialog';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import type { Meta } from '@/lib/api';
import { strings } from '@/lib/strings';
import { CompSwitcher } from './CompSwitcher';
import { NavLinks } from './NavLinks';
import { Wordmark } from './Wordmark';

/**
 * Where the top bar is too narrow for the links (see `TopBar`) it has none; the menu button opens them in a bottom sheet that slides
 * up. It is the shared Dialog, so it traps focus, closes on Escape or a tap outside, and gives
 * focus back to the button. It also closes when the route changes.
 */
export function MobileNav({ meta }: { meta: Meta | null }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  useEffect(() => setOpen(false), [pathname]);
  return (
    <div className="@min-[72rem]:hidden">
      <IconButton
        label={strings.shell.openMenu}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <Menu aria-hidden="true" className="size-5" />
      </IconButton>
      <Dialog open={open} onOpenChange={setOpen} title={strings.shell.menuTitle} variant="sheet">
        <div className="flex flex-col gap-4 overflow-y-auto p-4">
          <div className="flex items-center justify-between">
            <Wordmark />
            <DialogClose asChild>
              <IconButton label={strings.shell.closeMenu}>
                <X aria-hidden="true" className="size-5" />
              </IconButton>
            </DialogClose>
          </div>
          <NavLinks variant="sheet" onNavigate={() => setOpen(false)} />
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <Suspense fallback={null}>
              {meta ? <CompSwitcher competitions={meta.competitions} /> : null}
            </Suspense>
            <ThemeToggle />
          </div>
        </div>
      </Dialog>
    </div>
  );
}
