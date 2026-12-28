'use client';

import * as RadixDialog from '@radix-ui/react-dialog';
import { useRef, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { cn } from './cn';
import './overlay.css';

/**
 * - `center`: a modal card near the top of the screen (the command palette, the shortcut sheet).
 * - `sheet`: a modal sheet that slides up from the bottom (the phone menu, the chat below 1280px).
 * - `dock`: a non-modal panel rendered in place, so the layout around it makes room (the chat at 1280px and up).
 * - `corner`: a non-modal card fixed in the bottom corner, or along the bottom of a phone (the demo).
 *   Tab leaves it for the page, and whoever closes it places focus.
 */
export type DialogVariant = 'center' | 'sheet' | 'dock' | 'corner';

const CONTENT: Record<DialogVariant, string> = {
  center:
    'sl-center fixed left-1/2 top-[12vh] z-50 w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 overflow-hidden rounded-board border border-line-strong bg-slate',
  sheet:
    'sl-sheet fixed inset-x-0 bottom-0 z-50 flex max-h-[88vh] flex-col rounded-t-board border border-b-0 border-line-strong bg-slate pb-[env(safe-area-inset-bottom)]',
  dock: 'sl-dock flex flex-col bg-slate',
  corner:
    'sl-corner fixed inset-x-3 bottom-3 z-[35] max-h-[calc(100dvh-4.5rem)] overflow-y-auto rounded-board border-2 border-line-strong bg-slate sm:left-auto sm:w-96 print:hidden',
};

/** Radix loops Tab inside every dialog; this stops the key before it gets there. */
function releaseTab(e: KeyboardEvent) {
  if (e.key === 'Tab') e.stopPropagation();
}

export interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The accessible name. Visible when `hideTitle` is false and no `header` is given. */
  title: string;
  description?: string;
  hideTitle?: boolean;
  /** The children render their own `DialogTitle`, so none is added here. */
  ownTitle?: boolean;
  /** The children render their own `DialogDescription`. */
  ownDescription?: boolean;
  variant?: DialogVariant;
  /** Element to focus on open; defaults to the first focusable inside. */
  initialFocus?: RefObject<HTMLElement | null>;
  /** Call `preventDefault` to keep the dialog open. */
  onEscapeKeyDown?: (event: globalThis.KeyboardEvent) => void;
  className?: string;
  children: ReactNode;
}

/**
 * The one dialog primitive (Radix): nav sheet, command palette, shortcut sheet, chat panel and demo
 * cards all go through it. It traps and restores focus (modal variants), closes on Escape, and marks
 * itself `data-scoutlens-modal` so single-key shortcuts stay quiet while it is open.
 */
export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  hideTitle = true,
  ownTitle = false,
  ownDescription = false,
  variant = 'center',
  initialFocus,
  onEscapeKeyDown,
  className,
  children,
}: DialogProps) {
  const returnTo = useRef<HTMLElement | null>(null);
  const modal = variant !== 'dock' && variant !== 'corner';

  const content = (
    <RadixDialog.Content
      data-scoutlens-modal={modal ? '' : undefined}
      data-variant={variant}
      {...(description || ownDescription ? {} : { 'aria-describedby': undefined })}
      {...(onEscapeKeyDown ? { onEscapeKeyDown } : {})}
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
        // Not out of the demo card: its owner places focus, and it may have taken focus while
        // another dialog (the palette that started it) was still closing.
        if (variant === 'corner' || document.activeElement?.closest('[data-variant="corner"]'))
          return;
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
        <RadixDialog.Title className={hideTitle ? 'sr-only' : 'px-4 pt-3 text-lg'}>
          {title}
        </RadixDialog.Title>
      )}
      {description ? (
        <RadixDialog.Description className="sr-only">{description}</RadixDialog.Description>
      ) : null}
      {variant === 'corner' ? <div onKeyDown={releaseTab}>{children}</div> : children}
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

/** The visible description, for a dialog that sets `ownDescription`. */
export const DialogDescription = RadixDialog.Description;
