'use client';

import { toast } from 'sonner';
import { strings } from '@/lib/strings';

/**
 * Stub until the shortlist board exists (phase 5a). It is a real button with a real response, not
 * a dead control: it says plainly that the feature is not built yet.
 */
export function AddToShortlist({ playerName }: { playerName: string }) {
  return (
    <button
      type="button"
      onClick={() => toast.info(strings.profile.shortlistSoon)}
      aria-label={`${strings.profile.addToShortlist}: ${playerName}`}
      className="rounded-md border border-line px-3 py-1.5 text-sm hover:bg-surface-raised"
    >
      {strings.profile.addToShortlist}
    </button>
  );
}
