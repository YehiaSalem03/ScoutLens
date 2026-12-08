import type { Metadata } from 'next';
import localFont from 'next/font/local';
import type { ReactNode } from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { THEME_SCRIPT, ThemeProvider } from '@/components/ui/ThemeProvider';
import { fetchMeta, type Meta } from '@/lib/api';
import { strings } from '@/lib/strings';
import { Providers } from './providers';
import './globals.css';

export const metadata: Metadata = { title: strings.appName, description: strings.tagline };

/** Inter (SIL OFL), self-hosted from app/fonts so builds never depend on a font CDN. */
const inter = localFont({
  src: './fonts/Inter-latin-variable.woff2',
  variable: '--font-inter',
  weight: '100 900',
  display: 'swap',
});

/** Root layout (server): loads /meta once for the whole shell; a dead API degrades to a banner. */
export default async function RootLayout({ children }: { children: ReactNode }) {
  const meta: Meta | null = await fetchMeta().catch(() => null);
  return (
    // The inline script sets `.dark` before first paint, so the class differs from the server HTML.
    <html lang="en" className={inter.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <ThemeProvider>
          <Providers>
            <AppShell meta={meta}>{children}</AppShell>
          </Providers>
        </ThemeProvider>
      </body>
    </html>
  );
}
