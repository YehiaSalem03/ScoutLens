import type { ReactNode } from 'react';
import { Suspense } from 'react';
import { ChatDrawer } from '@/components/ai/ChatDrawer';
import type { Meta } from '@/lib/api';
import { strings } from '@/lib/strings';
import { CompSwitcher } from './CompSwitcher';
import { StatsBombLogo } from './StatsBombLogo';
import { ThemeToggle } from '@/components/ui/ThemeToggle';

/** Routes not built yet render as disabled items so the shell shows the whole product honestly. */
const NAV = [
  { href: '/', label: strings.nav.home, enabled: true },
  { href: '/teams', label: strings.nav.teams, enabled: true },
  { href: '/compare', label: strings.nav.compare, enabled: true },
  { href: '/shortlist', label: strings.nav.shortlist, enabled: true },
  { href: '/squad-lab', label: strings.nav.squadLab, enabled: true },
  { href: '/matches', label: strings.nav.matches, enabled: true },
] as const;

/**
 * Sidebar + top bar + attribution footer. A server component: `meta` is fetched once by the root
 * layout. When the API is down `meta` is null and the shell still renders, with a banner, so the
 * failure is visible instead of a blank page.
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
      <aside className="hidden w-56 shrink-0 border-r border-line bg-surface p-4 md:block print:hidden">
        <div className="mb-6">
          <p className="text-lg font-semibold text-brand-500">{strings.appName}</p>
          <p className="text-xs text-ink-muted">{strings.tagline}</p>
        </div>
        <nav aria-label="Primary">
          <ul className="space-y-1">
            {NAV.map((item) => (
              <li key={item.href}>
                {item.enabled ? (
                  <a
                    href={item.href}
                    className="block rounded-md px-3 py-2 text-sm text-ink hover:bg-surface-raised"
                  >
                    {item.label}
                  </a>
                ) : (
                  <span aria-disabled="true" className="block px-3 py-2 text-sm text-ink-muted/60">
                    {item.label}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-4 border-b border-line px-6 py-3 print:hidden">
          <Suspense fallback={null}>
            {meta ? <CompSwitcher competitions={meta.competitions} /> : <span />}
          </Suspense>
          <div className="flex items-center gap-3">
            <ThemeToggle />
            {meta && (
              <span className="text-xs text-ink-muted">
                {strings.shell.dataVersion(meta.data_version)}
              </span>
            )}
          </div>
        </header>
        {!meta && (
          <p role="alert" className="bg-surface-raised px-6 py-2 text-sm text-warning">
            {strings.shell.metaUnavailable}
          </p>
        )}
        <main id="content" className="flex-1 px-6 py-6">
          {children}
        </main>
        <footer className="flex flex-wrap items-center gap-4 border-t border-line px-6 py-4 text-xs text-ink-muted">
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
        </footer>
      </div>
      <ChatDrawer />
    </div>
  );
}
