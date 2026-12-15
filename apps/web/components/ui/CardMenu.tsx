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
  /** Receives the button that was chosen, so an action can find the card it belongs to. */
  onSelect?: (trigger: HTMLElement) => void;
  disabled?: boolean;
}

/**
 * The small "..." menu in a card header. Holds the controls that used to sit under every card
 * (Ask why, the computed source note) so the card body stays quiet. Focus moves to the first
 * action on open; arrow keys, Home and End move between actions. It closes on Escape and after an
 * action (focus returns to the button), on Tab and on an outside click (focus stays where it went).
 */
export function CardMenu({ items, label }: { items: readonly CardMenuItem[]; label: string }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const menuId = useId();

  const actions = () =>
    Array.from(
      list.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? [],
    );

  useEffect(() => {
    if (open) actions()[0]?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        button.current?.focus();
      } else if (e.key === 'Tab') {
        setOpen(false);
      } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
        const items = actions();
        if (items.length === 0) return;
        e.preventDefault();
        const at = items.indexOf(document.activeElement as HTMLButtonElement);
        const next =
          e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? items.length - 1
              : e.key === 'ArrowDown'
                ? (at + 1) % items.length
                : (at <= 0 ? items.length : at) - 1;
        items[next]?.focus();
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
    <div ref={root} data-image-ignore="" className="relative print:hidden">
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
          ref={list}
          id={menuId}
          role="menu"
          aria-label={label}
          className="absolute right-0 z-20 mt-1 w-64 rounded-md border border-line-strong bg-slate p-1 shadow-lg"
        >
          {items.map((item) =>
            item.onSelect ? (
              <button
                key={item.key}
                type="button"
                role="menuitem"
                disabled={item.disabled}
                tabIndex={-1}
                onClick={(e) => {
                  item.onSelect?.(e.currentTarget);
                  setOpen(false);
                  button.current?.focus();
                }}
                className={cn(
                  'flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm text-chalk hover:bg-slate-2 disabled:opacity-60',
                )}
              >
                {item.icon}
                {item.label}
              </button>
            ) : (
              <div key={item.key} role="presentation" className="px-2 py-1.5 text-sm">
                <p className="font-medium text-chalk">{item.label}</p>
                {item.description && <p className="text-sm text-chalk-2">{item.description}</p>}
              </div>
            ),
          )}
        </div>
      )}
    </div>
  );
}
