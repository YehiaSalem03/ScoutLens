import type { ReactNode } from 'react';
import { HoldFirstPaint } from '@/components/layout/HoldFirstPaint';

/** The comparison is in the first paint, not a skeleton. */
export default function CompareLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <HoldFirstPaint />
      {children}
    </>
  );
}
