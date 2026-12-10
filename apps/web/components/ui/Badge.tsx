import type { ReactNode } from 'react';
import { cn } from './cn';

export type Tone = 'positive' | 'negative' | 'warning' | 'neutral' | 'info' | 'brand' | 'ai';

/** Soft tones: tinted background plus same-hue text, both checked for AA in theme.css. */
const TONE: Record<Tone, string> = {
  positive: 'bg-positive/12 text-positive',
  negative: 'bg-negative/12 text-negative',
  warning: 'bg-warning/12 text-warning',
  info: 'bg-info/12 text-info',
  brand: 'bg-brand-500/12 text-brand-500',
  ai: 'bg-ai-accent/12 text-ai-accent',
  neutral: 'bg-surface-raised text-ink-muted',
};

/** Text colour for a tone, for figures and deltas that are not pills. */
export const TONE_TEXT: Record<Tone, string> = {
  positive: 'text-positive',
  negative: 'text-negative',
  warning: 'text-warning',
  info: 'text-info',
  brand: 'text-brand-500',
  ai: 'text-ai-accent',
  neutral: 'text-ink',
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
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium',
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
