'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NuqsAdapter } from 'nuqs/adapters/next/app';
import { useState, type ReactNode } from 'react';
import { Toaster } from 'sonner';

/**
 * Client providers. The QueryClient is created in state (not module scope) so server renders
 * never share a cache between requests. Data endpoints are immutable within one data_version,
 * so queries never go stale on their own; the version is part of every query key instead.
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
        {children}
        <Toaster theme="dark" position="bottom-right" />
      </QueryClientProvider>
    </NuqsAdapter>
  );
}
