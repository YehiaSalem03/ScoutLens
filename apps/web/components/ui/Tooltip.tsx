'use client';

import * as RadixTooltip from '@radix-ui/react-tooltip';
import type { ReactNode } from 'react';
import { CHART_TOOLTIP_CLASS } from '@/lib/chart-theme';

/**
 * Hover and focus tooltip (Radix: keyboard-reachable, Escape to close, aria-describedby). It
 * carries the same look as the chart tooltips so the app has one tooltip style. The trigger
 * must be focusable if the hint matters to keyboard users (TermHint makes its own so).
 */
export function Tooltip({
  content,
  children,
  side = 'top',
}: {
  content: ReactNode;
  children: ReactNode;
  side?: 'top' | 'bottom' | 'left' | 'right';
}) {
  return (
    <RadixTooltip.Provider delayDuration={150}>
      <RadixTooltip.Root>
        <RadixTooltip.Trigger asChild>{children}</RadixTooltip.Trigger>
        <RadixTooltip.Portal>
          <RadixTooltip.Content
            side={side}
            sideOffset={6}
            className={`z-50 max-w-64 ${CHART_TOOLTIP_CLASS}`}
          >
            {content}
          </RadixTooltip.Content>
        </RadixTooltip.Portal>
      </RadixTooltip.Root>
    </RadixTooltip.Provider>
  );
}
