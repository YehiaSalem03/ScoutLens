import type { ReactNode } from 'react';
import { PitchLines } from '@/components/team/XiBoard';
import { cn } from '@/components/ui/cn';

/** The drawn pitch the squad lab and the shadow team share: slots are placed on it in percent. */
export function Pitch({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        'relative mx-auto aspect-[68/100] w-full max-w-xl rounded-board bg-slate-2',
        className,
      )}
    >
      <PitchLines />
      {children}
    </div>
  );
}
