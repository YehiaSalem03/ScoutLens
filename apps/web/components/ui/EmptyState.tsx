import { Inbox } from 'lucide-react';
import type { ReactNode } from 'react';

/**
 * Says why there is nothing to show. A blank panel is indistinguishable from a broken one, so
 * every empty card and empty result list goes through here with a reason (`empty_reason`).
 */
export function EmptyState({
  title,
  children,
  action,
}: {
  title?: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div
      role="status"
      className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-line-strong px-4 py-8 text-center"
    >
      <Inbox aria-hidden="true" className="size-6 text-ink-muted" />
      {title && <p className="font-medium text-ink">{title}</p>}
      <p className="max-w-prose text-sm text-ink-muted">{children}</p>
      {action}
    </div>
  );
}
