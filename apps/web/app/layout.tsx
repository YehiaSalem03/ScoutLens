import type { Metadata } from 'next';
import localFont from 'next/font/local';
import type { ReactNode } from 'react';
import { Splash } from '@/components/brand/SplashOverlay';
import { SPLASH_SCRIPT } from '@/components/brand/splash';
import { AppShell } from '@/components/layout/AppShell';
import { DemoOff } from '@/components/layout/DemoOff';
import { THEME_SCRIPT, ThemeProvider } from '@/components/ui/ThemeProvider';
import { ApiError, fetchMeta, type Meta } from '@/lib/api';
import { strings } from '@/lib/strings';
import { Providers } from './providers';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL(process.env['SITE_URL'] ?? 'http://localhost:3000'),
  title: strings.appName,
  description: strings.tagline,
  icons: { icon: '/favicon.svg' },
  openGraph: {
    title: strings.appName,
    description: strings.tagline,
    siteName: strings.appName,
    type: 'website',
    images: [{ url: '/og.png', width: 1200, height: 630, alt: strings.og.alt }],
  },
  // No images here: X then takes each page's openGraph image, drawn ones included.
  twitter: { card: 'summary_large_image' },
};

/**
 * Archivo (SIL OFL), self-hosted from app/fonts so builds never depend on a font CDN. One variable
 * file with weight (100-900) and width (62-125) axes; the width axis is the display voice (see
 * globals.css). The latin subset covers western names; rarer letters fall back to the system font.
 */
const archivo = localFont({
  src: './fonts/Archivo-latin-variable.woff2',
  variable: '--font-archivo',
  weight: '100 900',
  display: 'swap',
});

/**
 * Root layout (server): loads /meta once for the whole shell; a dead API degrades to a banner, and
 * a switched-off demo (451) replaces the whole site with one page.
 */
export default async function RootLayout({ children }: { children: ReactNode }) {
  let demoOff = false;
  const meta: Meta | null = await fetchMeta().catch((error: unknown) => {
    demoOff = error instanceof ApiError && error.status === 451;
    return null;
  });
  return (
    // The inline scripts set `.dark` and `.splash-*` before first paint, so the class differs from the server HTML.
    <html lang="en" className={archivo.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        {!demoOff && <script dangerouslySetInnerHTML={{ __html: SPLASH_SCRIPT }} />}
        <noscript>
          <style>{'[data-splash]{display:none}'}</style>
        </noscript>
      </head>
      <body>
        {demoOff ? (
          <DemoOff />
        ) : (
          <>
            <Splash />
            <ThemeProvider>
              <Providers>
                <AppShell meta={meta}>{children}</AppShell>
              </Providers>
            </ThemeProvider>
          </>
        )}
      </body>
    </html>
  );
}
