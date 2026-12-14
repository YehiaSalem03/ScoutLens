import type { ReactNode } from 'react';
import { cn } from './cn';

export type Tone = 'positive' | 'negative' | 'warning' | 'neutral' | 'info' | 'brand' | 'ai';

/** Soft tones: tinted background plus same-hue text, both checked for AA in theme.css. */
const TONE: Record<Tone, string> = {
  positive: 'bg-success/12 text-success',
  negative: 'bg-danger/12 text-danger',
  warning: 'bg-warn/12 text-warn',
  info: 'bg-neutral/12 text-neutral',
  brand: 'bg-chalk/10 text-chalk',
  ai: 'bg-slate-2 text-chalk-2',
  neutral: 'bg-slate-2 text-chalk-2',
};

/** Text colour for a tone, for figures and deltas that are not pills. */
export const TONE_TEXT: Record<Tone, string> = {
  positive: 'text-success',
  negative: 'text-danger',
  warning: 'text-warn',
  info: 'text-neutral',
  brand: 'text-chalk',
  ai: 'text-chalk-2',
  neutral: 'text-chalk',
};

/**
 * A small status pill. Colour is never the only carrier: pass an `icon` (or put a sign in the
 * text) beside the label.
 */
export function Badge({
  tone = 'neutral',
  icon,
  className,
  children,
  ...rest
}: {
  tone?: Tone;
  icon?: ReactNode;
  className?: string;
  children: ReactNode;
} & Omit<React.HTMLAttributes<HTMLSpanElement>, 'className' | 'children'>) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-sm font-medium',
        TONE[tone],
        className,
      )}
      {...rest}
    >
      {icon}
      {children}
    </span>
  );
}

export { Badge as Pill };
