import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { HoldFirstPaint } from '@/components/layout/HoldFirstPaint';
import { fetchPlayerHeader } from '@/lib/api';

/**
 * Decides the HTTP status before anything streams: a segment's layout is not wrapped by its own
 * loading.tsx, so an unknown id is a real 404 here instead of a 200 with a not-found body. If the
 * API is down the check is skipped and the page shows its own error state.
 */
export default async function PlayerLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const numericId = Number(id);
  if (!Number.isInteger(numericId) || numericId <= 0) notFound();
  let known = true;
  try {
    known = (await fetchPlayerHeader(numericId)) !== null;
  } catch {
    // The page reports API failures itself.
  }
  if (!known) notFound();
  return (
    <>
      <HoldFirstPaint />
      {children}
    </>
  );
}
