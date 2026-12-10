import type { ComponentPropsWithRef } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from './cn';

const CONTROL =
  'w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-muted disabled:opacity-60';

/** Text input. Callers supply the label (visible or `aria-label`); the control never labels itself. */
export function Input({ className, ...rest }: ComponentPropsWithRef<'input'>) {
  return <input className={cn(CONTROL, className)} {...rest} />;
}

/** Native select with a chevron, so the platform picker (and keyboard behaviour) is kept. */
export function Select({ className, children, ...rest }: ComponentPropsWithRef<'select'>) {
  return (
    <span className="relative inline-block">
      <select className={cn(CONTROL, 'appearance-none pr-8', className)} {...rest}>
        {children}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute right-2.5 top-1/2 size-4 -translate-y-1/2 text-ink-muted"
      />
    </span>
  );
}

/** Multi-line text input; callers supply the label. */
export function Textarea({ className, ...rest }: ComponentPropsWithRef<'textarea'>) {
  return <textarea className={cn(CONTROL, className)} {...rest} />;
}
