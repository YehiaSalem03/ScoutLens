'use client';

import * as RadixDialog from '@radix-ui/react-dialog';
import { useRef, type ReactNode, type RefObject } from 'react';
import { cn } from './cn';
import './overlay.css';

/**
 * - `center`: a modal card near the top of the screen (the command palette, the shortcut sheet).
 * - `sheet`: a modal sheet that slides up from the bottom (the phone menu, the chat below 1280px).
 * - `dock`: a non-modal panel rendered in place, so the layout around it makes room (the chat at 1280px and up).
 */
export type DialogVariant = 'center' | 'sheet' | 'dock';

const CONTENT: Record<DialogVariant, string> = {
  center:
    'sl-center fixed left-1/2 top-[12vh] z-50 w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 overflow-hidden rounded-board border border-line-strong bg-slate',
  sheet:
    'sl-sheet fixed inset-x-0 bottom-0 z-50 flex max-h-[88vh] flex-col rounded-t-board border border-b-0 border-line-strong bg-slate pb-[env(safe-area-inset-bottom)]',
  dock: 'sl-dock flex flex-col bg-slate',
};

export interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The accessible name. Visible when `hideTitle` is false and no `header` is given. */
  title: string;
  description?: string;
  hideTitle?: boolean;
  /** The children render their own `DialogTitle`, so none is added here. */
  ownTitle?: boolean;
  variant?: DialogVariant;
  /** Element to focus on open; defaults to the first focusable inside. */
  initialFocus?: RefObject<HTMLElement | null>;
  className?: string;
  children: ReactNode;
}

/**
 * The one dialog primitive (Radix): nav sheet, command palette, shortcut sheet and the chat panel
 * all go through it. It traps and restores focus (modal variants), closes on Escape, and marks
 * itself `data-scoutlens-modal` so single-key shortcuts stay quiet while it is open.
 */
export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  hideTitle = true,
  ownTitle = false,
  variant = 'center',
  initialFocus,
  className,
  children,
}: DialogProps) {
  const returnTo = useRef<HTMLElement | null>(null);
  const modal = variant !== 'dock';

  const content = (
    <RadixDialog.Content
      data-scoutlens-modal={modal ? '' : undefined}
      data-variant={variant}
      {...(description ? {} : { 'aria-describedby': undefined })}
      onOpenAutoFocus={(e) => {
        returnTo.current =
          document.activeElement instanceof HTMLElement ? document.activeElement : null;
        if (initialFocus?.current) {
          e.preventDefault();
          initialFocus.current.focus();
        }
      }}
      onCloseAutoFocus={(e) => {
        // Radix returns focus to a Trigger; these dialogs are opened from elsewhere, so put it back ourselves.
        e.preventDefault();
        if (returnTo.current?.isConnected) returnTo.current.focus();
      }}
      // A docked panel must not close when the page behind it is used.
      {...(modal
        ? {}
        : {
            onInteractOutside: (e: Event) => e.preventDefault(),
          })}
      className={cn(CONTENT[variant], className)}
    >
      {ownTitle ? null : (
        <RadixDialog.Title className={hideTitle ? 'sr-only' : 'px-4 pt-3 text-xl'}>
          {title}
        </RadixDialog.Title>
      )}
      {description ? (
        <RadixDialog.Description className="sr-only">{description}</RadixDialog.Description>
      ) : null}
      {children}
    </RadixDialog.Content>
  );

  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange} modal={modal}>
      {modal ? (
        <RadixDialog.Portal>
          <RadixDialog.Overlay className="sl-overlay fixed inset-0 z-40 bg-board/80" />
          {content}
        </RadixDialog.Portal>
      ) : (
        content
      )}
    </RadixDialog.Root>
  );
}

/** A close control that closes the surrounding Dialog; style it with `className`. */
export const DialogClose = RadixDialog.Close;

/** The visible title, for a dialog that sets `ownTitle`. */
export const DialogTitle = RadixDialog.Title;
