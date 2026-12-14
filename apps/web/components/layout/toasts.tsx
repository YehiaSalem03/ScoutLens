'use client';

import { toast, Toaster } from 'sonner';
import { useTheme } from '@/components/ui/ThemeProvider';
import { strings } from '@/lib/strings';

/** The toast host, drawn with board tokens. Toasts follow the active theme. */
export function AppToaster() {
  const { resolved } = useTheme();
  return (
    <Toaster
      theme={resolved}
      position="bottom-right"
      toastOptions={{
        unstyled: true,
        classNames: {
          toast:
            'flex w-full items-center gap-3 rounded-board border border-line-strong bg-slate p-3 text-base text-chalk',
          title: 'font-medium text-chalk',
          description: 'text-sm text-chalk-2',
          actionButton:
            'ml-auto shrink-0 rounded-ctl bg-marker px-3 py-1 text-sm font-medium text-marker-ink',
          cancelButton: 'ml-auto shrink-0 rounded-ctl px-3 py-1 text-sm text-chalk-2',
          icon: 'shrink-0',
        },
      }}
    />
  );
}

/** A confirmation. Name it after the action: "Add to shortlist" gives "Added to shortlist". */
export function notifySuccess(message: string): void {
  toast.success(message);
}

export function notifyInfo(message: string): void {
  toast.info(message);
}

/** A failed action: say what did not happen. */
export function notifyError(message: string = strings.toast.actionFailed): void {
  toast.error(message);
}

/**
 * A confirmation with Undo, for add, remove and move. `onUndo` puts things back; the toast then
 * says "Undone". The toast stays long enough to reach the button.
 */
export function notifyUndo(message: string, onUndo: () => void, label = strings.toast.undo): void {
  toast.success(message, {
    duration: 6000,
    action: {
      label,
      onClick: () => {
        onUndo();
        toast(strings.toast.undone);
      },
    },
  });
}
