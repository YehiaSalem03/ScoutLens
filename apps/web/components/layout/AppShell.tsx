import type { ReactNode } from 'react';
import Link from 'next/link';
import { ChatPanelLoader } from '@/components/ai/ChatPanelLoader';
import { DemoHost } from '@/components/demo/DemoHost';
import type { Meta } from '@/lib/api';
import { strings } from '@/lib/strings';
import { ShellProvider } from './ShellProvider';
import { StatsBombLogo } from './StatsBombLogo';
import { TopBar } from './TopBar';

/**
 * Top bar, content, attribution footer, and the Scout Desk panel beside the content. A server
 * component: `meta` is fetched once by the root layout. When the API is down `meta` is null and the
 * shell still renders, with a banner, so the failure is visible instead of a blank page.
 *
 * The page is a column (top bar, then a row of content and chat). The chat docks as the row's
 * second child at 1280px and up, so opening it makes the content narrower instead of covering it.
 */
export function AppShell({ meta, children }: { meta: Meta | null; children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-slate focus:p-2"
      >
        {strings.shell.skipToContent}
      </a>
      <ShellProvider>
        <TopBar meta={meta} />
        {/* Before the pages, so Tab goes from the demo card into the page. */}
        <DemoHost />
        <div className="flex flex-1">
          <div className="flex min-w-0 flex-1 flex-col">
            {!meta && (
              <p role="alert" className="bg-slate px-6 py-2 text-base text-warn">
                {strings.shell.metaUnavailable}
              </p>
            )}
            <main id="content" className="flex-1 px-4 py-6 md:px-6">
              {children}
            </main>
            <footer className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line px-4 py-4 text-sm text-chalk-2 md:px-6">
              <StatsBombLogo />
              <p>
                <a href={strings.footer.attributionUrl} className="underline" rel="noreferrer">
                  {strings.footer.attribution}
                </a>
                . {strings.footer.modelNote}
              </p>
              <p>
                <Link href="/how-it-works" className="underline">
                  {strings.footer.howItWorks}
                </Link>
              </p>
              {meta && (
                <p className="md:ml-auto print:hidden" data-testid="data-version">
                  {strings.shell.dataVersion(meta.data_version)}
                </p>
              )}
            </footer>
          </div>
          <ChatPanelLoader />
        </div>
      </ShellProvider>
    </div>
  );
}
