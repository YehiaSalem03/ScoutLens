import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { fetchMeta, type Meta } from '@/lib/api';
import { strings } from '@/lib/strings';
import { Providers } from './providers';
import './globals.css';

export const metadata: Metadata = { title: strings.appName, description: strings.tagline };

/** Root layout (server): loads /meta once for the whole shell; a dead API degrades to a banner. */
export default async function RootLayout({ children }: { children: ReactNode }) {
  const meta: Meta | null = await fetchMeta().catch(() => null);
  return (
    <html lang="en" className="dark">
      <body>
        <Providers>
          <AppShell meta={meta}>{children}</AppShell>
        </Providers>
      </body>
    </html>
  );
}
