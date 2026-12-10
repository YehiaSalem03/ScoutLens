'use client';

import { Monitor, Moon, Sun, type LucideIcon } from 'lucide-react';
import { strings } from '@/lib/strings';
import { cn } from './cn';
import { useTheme, type ThemeChoice } from './ThemeProvider';

const OPTIONS: { value: ThemeChoice; label: string; Icon: LucideIcon }[] = [
  { value: 'system', label: strings.ui.theme.system, Icon: Monitor },
  { value: 'light', label: strings.ui.theme.light, Icon: Sun },
  { value: 'dark', label: strings.ui.theme.dark, Icon: Moon },
];

/** System / light / dark, as a radio group so the current choice is announced and keyboard-reachable. */
export function ThemeToggle({ className }: { className?: string }) {
  const { choice, setChoice } = useTheme();
  return (
    <div
      role="radiogroup"
      aria-label={strings.ui.theme.label}
      className={cn(
        'inline-flex rounded-md border border-line-strong p-0.5 print:hidden',
        className,
      )}
    >
      {OPTIONS.map(({ value, label, Icon }) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={choice === value}
          aria-label={label}
          title={label}
          onClick={() => setChoice(value)}
          className={cn(
            'inline-flex size-7 items-center justify-center rounded text-ink-muted hover:text-ink',
            choice === value && 'bg-surface-raised text-ink',
          )}
        >
          <Icon aria-hidden="true" className="size-4" />
        </button>
      ))}
    </div>
  );
}
