'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { LazyMotion, MotionConfig } from 'motion/react';
import { NuqsAdapter } from 'nuqs/adapters/next/app';
import { useState, type ReactNode } from 'react';
import { AppToaster } from '@/components/layout/toasts';
import type features from './motion-features';

const loadMotionFeatures = () =>
  import('./motion-features').then(
    (mod) => mod.default,
    () => {
      // The chunk never arrived: show everything that was waiting to animate in (globals.css).
      document.documentElement.classList.add('no-motion');
      return {} as typeof features;
    },
  );

/**
 * Client providers. The QueryClient is created in state (not module scope) so server renders
 * never share a cache between requests. Data endpoints are immutable within one data_version,
 * so queries never go stale on their own; the version is part of every query key instead.
 *
 * Motion runs on `domMax`, not `domAnimation`: the sliding nav bar and the sortable result rows
 * use layout animation, which only the larger feature set carries. It is fetched after hydration,
 * so until it arrives `m` elements hold their first frame.
 */
export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { staleTime: Infinity, retry: 1, refetchOnWindowFocus: false } },
      }),
  );
  return (
    <NuqsAdapter>
      <QueryClientProvider client={client}>
        <LazyMotion features={loadMotionFeatures} strict>
          <MotionConfig reducedMotion="user">{children}</MotionConfig>
        </LazyMotion>
        <AppToaster />
      </QueryClientProvider>
    </NuqsAdapter>
  );
}
