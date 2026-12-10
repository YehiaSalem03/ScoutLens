'use client';

import { MessageCircle, Search } from 'lucide-react';
import { Suspense, useState } from 'react';
import { CHAT_TOGGLE_EVENT } from '@/components/ai/chat-events';
import { Button, IconButton } from '@/components/ui/Button';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { CommandPalette } from '@/components/search/CommandPalette';
import type { Meta } from '@/lib/api';
import { strings } from '@/lib/strings';
import { AiStatusPill } from './AiStatusPill';
import { CompSwitcher } from './CompSwitcher';
import { MobileNav } from './MobileNav';
import { ShortlistLink } from './ShortlistLink';

/**
 * The top bar: menu button (phones), player search (Cmd/Ctrl+K), the competition label or
 * switcher, the shortlist count, the AI status pill and the theme toggle. The data version lives
 * in the footer, not here.
 */
export function TopBar({ meta }: { meta: Meta | null }) {
  const [searchOpen, setSearchOpen] = useState(false);
  return (
    <header className="flex items-center gap-2 border-b border-line px-4 py-2 md:px-6 print:hidden">
      <MobileNav />
      <p className="text-base font-semibold text-brand-500 md:hidden">{strings.appName}</p>
      <div className="hidden min-w-0 sm:block">
        <Suspense fallback={null}>
          {meta ? <CompSwitcher competitions={meta.competitions} /> : null}
        </Suspense>
      </div>
      <div className="ml-auto flex items-center gap-1 sm:gap-2">
        <div className="hidden md:block">
          <Button
            variant="secondary"
            size="sm"
            className="text-ink-muted"
            icon={<Search aria-hidden="true" className="size-4" />}
            onClick={() => setSearchOpen(true)}
            aria-haspopup="dialog"
          >
            {strings.shell.searchButton}
            <kbd className="ml-2 rounded border border-line px-1 text-xs">⌘K</kbd>
          </Button>
        </div>
        <IconButton
          label={strings.shell.searchButton}
          className="md:hidden"
          onClick={() => setSearchOpen(true)}
          aria-haspopup="dialog"
        >
          <Search aria-hidden="true" className="size-5" />
        </IconButton>
        <span className="hidden sm:inline-flex">
          <AiStatusPill />
        </span>
        <ShortlistLink />
        <div className="hidden sm:block">
          <ThemeToggle />
        </div>
        <IconButton
          label={strings.chat.openFromMenu}
          className="md:hidden"
          onClick={() => window.dispatchEvent(new Event(CHAT_TOGGLE_EVENT))}
        >
          <MessageCircle aria-hidden="true" className="size-5" />
        </IconButton>
      </div>
      <CommandPalette open={searchOpen} onOpenChange={setSearchOpen} />
    </header>
  );
}
