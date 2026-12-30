'use client';

import { MessageCircle, Search } from 'lucide-react';
import { Suspense } from 'react';
import { CHAT_TOGGLE_EVENT } from '@/components/ai/chat-events';
import { preloadChatPanel } from '@/components/ai/ChatPanelLoader';
import { preloadCommandPalette } from '@/components/search/CommandPaletteLoader';
import { Button, IconButton } from '@/components/ui/Button';
import { Kbd } from '@/components/ui/Kbd';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import type { Meta } from '@/lib/api';
import { useModLabel } from '@/lib/shortcuts';
import { strings } from '@/lib/strings';
import { useScrolled } from '@/lib/use-scrolled';
import { AiStatusPill } from './AiStatusPill';
import { CompSwitcher } from './CompSwitcher';
import { MobileNav } from './MobileNav';
import { NavLinks } from './NavLinks';
import { ShortlistLink } from './ShortlistLink';
import { useShell } from './ShellProvider';
import { Wordmark } from './Wordmark';

/**
 * The top bar: frosted glass over the page, with a hairline underneath that brightens once the page
 * has scrolled. It carries the wordmark and the screens when they fit; otherwise the menu button
 * opens them in a sheet. Search, the shortlist and Scout Desk are always here, because the chat has
 * no floating button. The data version lives in the footer, not here.
 *
 * What shows is decided by the bar's own width (container queries on the header), not the window's:
 * the window includes the scrollbar and the bar does not, and a viewport breakpoint cannot know
 * either. Each step below is the smallest bar width at which that step's contents fit with room
 * to spare; `e2e/topbar.spec.ts` sweeps the widths with a classic scrollbar to keep it so. The
 * steps measure the bar inside its padding, which is 48px narrower than the bar from `md`.
 *   - below 21rem: the word "ScoutLens" gives way to the glass mark
 *   - from NAV: the screens, the competition switcher and the theme toggle replace the menu button
 *   - from WIDE: the word on the search button and the Case study and How it works links
 *   - from WIDEST: the Ctrl K hint and the AI status
 */
export function TopBar({ meta }: { meta: Meta | null }) {
  const { openSearch } = useShell();
  const mod = useModLabel();
  const scrolled = useScrolled();
  return (
    <header
      data-scrolled={scrolled}
      className="@container sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-line bg-board/80 px-4 backdrop-blur-md transition-colors duration-(--dur-2) data-[scrolled=true]:border-line-strong supports-[not(backdrop-filter:blur(1px))]:bg-board md:px-6 print:hidden"
    >
      <MobileNav meta={meta} />
      {/* On the narrowest phones the glass stands for the name; the menu still shows both. */}
      <Wordmark className="@max-[21rem]:[&_.sl-word]:sr-only" />
      <div className="ml-4 hidden @min-[72rem]:block">
        <NavLinks />
      </div>
      <div className="ml-auto flex items-center gap-1 sm:gap-2">
        <div className="hidden min-w-0 max-w-48 @min-[72rem]:block">
          <Suspense fallback={null}>
            {meta ? <CompSwitcher competitions={meta.competitions} /> : null}
          </Suspense>
        </div>
        <Button
          variant="secondary"
          size="sm"
          icon={<Search aria-hidden="true" className="size-4" />}
          onClick={openSearch}
          onPointerEnter={preloadCommandPalette}
          onFocus={preloadCommandPalette}
          onTouchStart={preloadCommandPalette}
          aria-haspopup="dialog"
          className="text-chalk-2 whitespace-nowrap"
        >
          <span className="sr-only @min-[85rem]:not-sr-only">{strings.shell.searchButton}</span>
          <span className="hidden @min-[92rem]:inline-flex">
            <Kbd aria-hidden="true" className="whitespace-nowrap">
              {mod} K
            </Kbd>
          </span>
        </Button>
        <span className="hidden @min-[92rem]:inline-flex">
          <AiStatusPill />
        </span>
        <ShortlistLink />
        <div className="hidden @min-[72rem]:block">
          <ThemeToggle />
        </div>
        <IconButton
          label={strings.shell.askButton}
          aria-haspopup="dialog"
          onClick={() => window.dispatchEvent(new Event(CHAT_TOGGLE_EVENT))}
          onPointerEnter={preloadChatPanel}
          onFocus={preloadChatPanel}
          onTouchStart={preloadChatPanel}
        >
          <MessageCircle aria-hidden="true" className="size-5" />
        </IconButton>
      </div>
    </header>
  );
}
