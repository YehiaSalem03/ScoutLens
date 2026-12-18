'use client';

import * as RadixTabs from '@radix-ui/react-tabs';
import { m } from 'motion/react';
import {
  createContext,
  useCallback,
  useContext,
  useId,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
} from 'react';
import { dur, ease, spring } from '@/lib/motion';
import { useReducedMotion } from '@/lib/use-reduced-motion';
import { cn } from './cn';

interface TabsState {
  /** The tab on show; the underline bar belongs to its trigger. */
  value: string | undefined;
  /** Which way the last switch went: 1 to a tab on the right, -1 to the left, 0 before any. */
  direction: -1 | 0 | 1;
  /** Unique per Tabs, so two sets of tabs on a page never share a sliding bar. */
  id: string;
}

const TabsContext = createContext<TabsState>({ value: undefined, direction: 0, id: 'tabs' });

/**
 * Radix tabs (roving focus, arrow keys, aria wiring) with the app's styling. The active tab is a
 * yellow bar that slides from tab to tab (a shared `layoutId` per set of tabs), never a box.
 * Keyboard focus is shown the same way in the focus colour (the bar turns blue, a tint and heavier
 * text), so it never reads as a stuck outline around the active tab. Panels fade in with a 12px
 * slide in the direction of travel; Radix mounts only the active one, so there is never a second
 * panel (and never a second `tabpanel` role) while another leaves.
 */
export function Tabs({
  value,
  defaultValue,
  onValueChange,
  ...rest
}: ComponentPropsWithoutRef<typeof RadixTabs.Root>) {
  const id = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const [inner, setInner] = useState(defaultValue);
  const [direction, setDirection] = useState<-1 | 0 | 1>(0);
  const shown = value ?? inner;

  const change = useCallback(
    (next: string) => {
      const tabs = Array.from(
        rootRef.current?.querySelectorAll<HTMLElement>('[role="tab"][data-tab-value]') ?? [],
      );
      const at = (v: string | undefined) => tabs.findIndex((t) => t.dataset.tabValue === v);
      const from = at(shown);
      const to = at(next);
      setDirection(from < 0 || to < 0 || from === to ? 0 : to > from ? 1 : -1);
      setInner(next);
      onValueChange?.(next);
    },
    [shown, onValueChange],
  );

  return (
    <TabsContext.Provider value={{ value: shown, direction, id }}>
      <RadixTabs.Root ref={rootRef} value={shown} onValueChange={change} {...rest} />
    </TabsContext.Provider>
  );
}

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
  children,
  value,
  ...rest
}: ComponentPropsWithoutRef<typeof RadixTabs.Trigger>) {
  const { value: active, id } = useContext(TabsContext);
  const reduced = useReducedMotion();
  return (
    <RadixTabs.Trigger
      value={value}
      data-tab-value={value}
      className={cn(
        'group relative whitespace-nowrap border-b-[3px] border-transparent px-3 py-2 text-sm font-medium text-chalk-2',
        'transition-colors duration-[var(--dur-1)] hover:text-chalk',
        'data-[state=active]:text-chalk',
        'focus-visible:bg-slate-2 focus-visible:text-chalk focus-visible:outline-none focus-visible:border-magnet-blue',
        className,
      )}
      {...rest}
    >
      {children}
      {active === value && (
        <m.span
          layoutId={`${id}-tab-bar`}
          data-testid="tab-bar"
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 -bottom-[3px] h-[3px] bg-[var(--handle)] group-focus-visible:bg-magnet-blue"
          transition={reduced ? { duration: 0 } : spring.soft}
        />
      )}
    </RadixTabs.Trigger>
  );
}

export function TabsContent({
  className,
  children,
  ...rest
}: ComponentPropsWithoutRef<typeof RadixTabs.Content>) {
  const { direction } = useContext(TabsContext);
  const reduced = useReducedMotion();
  // Enter only: the first panel on the page is simply there, a panel opened by a switch slides in.
  const enter = !reduced && direction !== 0;
  return (
    <RadixTabs.Content asChild {...rest}>
      <m.div
        data-reveal=""
        initial={enter ? { opacity: 0, x: direction * 12 } : false}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: dur.base, ease: ease.out }}
        className={cn('pt-4', className)}
      >
        {children}
      </m.div>
    </RadixTabs.Content>
  );
}
