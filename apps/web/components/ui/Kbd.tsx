import type { ComponentPropsWithoutRef } from 'react';
import { cn } from './cn';

/** A keyboard key, for shortcut hints. Decorative next to the action's own label. */
export function Kbd({ children, className, ...rest }: ComponentPropsWithoutRef<'kbd'>) {
  return (
    <kbd
      className={cn(
        'inline-flex min-w-6 items-center font-sans justify-center rounded-ctl border border-line-strong bg-slate-2 px-1.5 text-sm font-medium leading-6 text-chalk-2',
        className,
      )}
      {...rest}
    >
      {children}
    </kbd>
  );
}
