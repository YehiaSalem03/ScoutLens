'use client';

import { MessageCircle, Search } from 'lucide-react';
import { Suspense } from 'react';
import { CHAT_TOGGLE_EVENT } from '@/components/ai/chat-events';
import { Button, IconButton } from '@/components/ui/Button';
import { Kbd } from '@/components/ui/Kbd';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import type { Meta } from '@/lib/api';
import { useModLabel } from '@/lib/shortcuts';
import { strings } from '@/lib/strings';
import { AiStatusPill } from './AiStatusPill';
import { CompSwitcher } from './CompSwitcher';
import { MobileNav } from './MobileNav';
import { NavLinks } from './NavLinks';
import { ShortlistLink } from './ShortlistLink';
import { useShell } from './ShellProvider';
import { Wordmark } from './Wordmark';

/**
 * The top bar. From `lg` it carries the wordmark and the six screens; below that the menu button
 * opens them in a sheet. Search, the shortlist and Scout Desk are always here, because the chat has
 * no floating button. The data version lives in the footer, not here.
 */
export function TopBar({ meta }: { meta: Meta | null }) {
  const { openSearch } = useShell();
  const mod = useModLabel();
  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-line bg-board px-4 md:px-6 print:hidden">
      <MobileNav meta={meta} />
      <Wordmark />
      <div className="ml-4 hidden lg:block">
        <NavLinks />
      </div>
      <div className="ml-auto flex items-center gap-1 sm:gap-2">
        <div className="hidden min-w-0 max-w-48 lg:block">
          <Suspense fallback={null}>
            {meta ? <CompSwitcher competitions={meta.competitions} /> : null}
          </Suspense>
        </div>
        <Button
          variant="secondary"
          size="sm"
          icon={<Search aria-hidden="true" className="size-4" />}
          onClick={openSearch}
          aria-haspopup="dialog"
          className="text-chalk-2 min-[1440px]:whitespace-nowrap"
        >
          <span className="sr-only xl:not-sr-only">{strings.shell.searchButton}</span>
          <span className="hidden xl:inline-flex">
            <Kbd aria-hidden="true" className="min-[1440px]:whitespace-nowrap">
              {mod} K
            </Kbd>
          </span>
        </Button>
        <span className="hidden xl:inline-flex">
          <AiStatusPill />
        </span>
        <ShortlistLink />
        <div className="hidden lg:block">
          <ThemeToggle />
        </div>
        <IconButton
          label={strings.shell.askButton}
          aria-haspopup="dialog"
          onClick={() => window.dispatchEvent(new Event(CHAT_TOGGLE_EVENT))}
        >
          <MessageCircle aria-hidden="true" className="size-5" />
        </IconButton>
      </div>
    </header>
  );
}
