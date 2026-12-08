'use client';

import { MoreHorizontal } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { cn } from './cn';
import { IconButton } from './Button';

export interface CardMenuItem {
  key: string;
  label: string;
  /** Small print under the label (what this source line means). */
  description?: string;
  icon?: ReactNode;
  /** Absent = an information row, not an action. */
  onSelect?: () => void;
  disabled?: boolean;
}

/**
 * The small "..." menu in a card header. Holds the controls that used to sit under every card
 * (Ask why, the computed/AI source note) so the card body stays quiet. Closes on Escape, on an
 * outside click and after an action; Escape returns focus to the button.
 */
export function CardMenu({ items, label }: { items: readonly CardMenuItem[]; label: string }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (items.length === 0) return null;
  return (
    <div ref={root} className="relative print:hidden">
      <IconButton
        ref={button}
        label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((v) => !v)}
      >
        <MoreHorizontal aria-hidden="true" className="size-4" />
      </IconButton>
      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label={label}
          className="absolute right-0 z-20 mt-1 w-64 rounded-md border border-line-strong bg-surface p-1 shadow-lg"
        >
          {items.map((item) =>
            item.onSelect ? (
              <button
                key={item.key}
                type="button"
                role="menuitem"
                disabled={item.disabled}
                onClick={() => {
                  item.onSelect?.();
                  setOpen(false);
                }}
                className={cn(
                  'flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm text-ink hover:bg-surface-raised disabled:opacity-60',
                )}
              >
                {item.icon}
                {item.label}
              </button>
            ) : (
              <div key={item.key} role="presentation" className="px-2 py-1.5 text-sm">
                <p className="font-medium text-ink">{item.label}</p>
                {item.description && <p className="text-xs text-ink-muted">{item.description}</p>}
              </div>
            ),
          )}
        </div>
      )}
    </div>
  );
}
