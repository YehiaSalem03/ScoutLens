import type { ReactNode } from 'react';
import { ChatDrawer } from '@/components/ai/ChatDrawer';
import type { Meta } from '@/lib/api';
import { strings } from '@/lib/strings';
import { NavLinks } from './NavLinks';
import { StatsBombLogo } from './StatsBombLogo';
import { TopBar } from './TopBar';

/**
 * Sidebar + top bar + attribution footer. A server component: `meta` is fetched once by the root
 * layout. When the API is down `meta` is null and the shell still renders, with a banner, so the
 * failure is visible instead of a blank page.
 *
 * The sidebar is a full icon-and-label list from `lg`, an icon rail from `md`, and absent below
 * `md`, where the top bar's menu button opens the same links in a drawer.
 */
export function AppShell({ meta, children }: { meta: Meta | null; children: ReactNode }) {
  return (
    <div className="flex min-h-screen">
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-surface focus:p-2"
      >
        {strings.shell.skipToContent}
      </a>
      {/* The aside stretches to the full page height (so its background never stops short); the inner box sticks. */}
      <aside className="hidden w-16 shrink-0 border-r border-line bg-surface md:block lg:w-56 print:hidden">
        <div className="sticky top-0 flex h-screen flex-col gap-6 p-3 lg:p-4">
          <div>
            <p className="text-lg font-semibold text-brand-500">
              <span aria-hidden="true" className="block text-center lg:hidden">
                SL
              </span>
              <span className="sr-only lg:not-sr-only">{strings.appName}</span>
            </p>
            <p className="hidden text-xs text-ink-muted lg:block">{strings.tagline}</p>
          </div>
          <NavLinks rail />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar meta={meta} />
        {!meta && (
          <p role="alert" className="bg-surface-raised px-6 py-2 text-sm text-warning">
            {strings.shell.metaUnavailable}
          </p>
        )}
        <main id="content" className="flex-1 px-4 py-6 md:px-6">
          {children}
        </main>
        <footer className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line px-4 py-4 text-xs text-ink-muted md:px-6 md:pb-16">
          <StatsBombLogo />
          <p>
            {meta ? (
              <a href={meta.attribution.url} className="underline" rel="noreferrer">
                {meta.attribution.text}
              </a>
            ) : (
              strings.footer.logoCaption
            )}
            . {strings.footer.modelNote}
          </p>
          {meta && (
            <p className="md:ml-auto print:hidden" data-testid="data-version">
              {strings.shell.dataVersion(meta.data_version)}
            </p>
          )}
        </footer>
      </div>
      <ChatDrawer />
    </div>
  );
}
