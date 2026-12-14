'use client';

import * as RadixTabs from '@radix-ui/react-tabs';
import type { ComponentPropsWithoutRef } from 'react';
import { cn } from './cn';

/**
 * Radix tabs (roving focus, arrow keys, aria wiring) with the app's styling. The active tab is a
 * chalk underline, never a box. Keyboard focus is shown the same way, in the focus colour (blue
 * underline, a tint and heavier text), so it never reads as a stuck outline around the active tab.
 */
export const Tabs = RadixTabs.Root;

export function TabsList({ className, ...rest }: ComponentPropsWithoutRef<typeof RadixTabs.List>) {
  return (
    <RadixTabs.List
      className={cn('flex gap-1 overflow-x-auto overflow-y-hidden border-b border-line', className)}
      {...rest}
    />
  );
}

export function TabsTrigger({
  className,
  ...rest
}: ComponentPropsWithoutRef<typeof RadixTabs.Trigger>) {
  return (
    <RadixTabs.Trigger
      className={cn(
        'whitespace-nowrap border-b-[3px] border-transparent px-3 py-2 text-sm font-medium text-chalk-2',
        'transition-colors duration-[var(--dur-1)] hover:text-chalk',
        'data-[state=active]:border-chalk data-[state=active]:text-chalk',
        'focus-visible:bg-slate-2 focus-visible:text-chalk focus-visible:outline-none focus-visible:border-magnet-blue',
        'data-[state=active]:focus-visible:border-magnet-blue',
        className,
      )}
      {...rest}
    />
  );
}

export function TabsContent({
  className,
  ...rest
}: ComponentPropsWithoutRef<typeof RadixTabs.Content>) {
  return <RadixTabs.Content className={cn('pt-4', className)} {...rest} />;
}
