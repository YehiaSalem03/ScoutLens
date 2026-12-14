'use client';

import { useId, useState } from 'react';
import { MAX_NOTES_CHARS } from '@/lib/storage/shortlist-schema';
import { strings } from '@/lib/strings';

/** Saves on blur, not per keystroke, so typing never rewrites storage on every character. */
export function NotesEditor({ value, onSave }: { value: string; onSave: (notes: string) => void }) {
  const id = useId();
  const [draft, setDraft] = useState(value);
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="text-sm text-chalk-2">
        {strings.shortlist.notes}
      </label>
      <textarea
        id={id}
        value={draft}
        maxLength={MAX_NOTES_CHARS}
        rows={2}
        placeholder={strings.shortlist.notesPlaceholder}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => draft !== value && onSave(draft)}
        className="w-full rounded-ctl border border-line-strong bg-board p-2 text-base text-chalk"
      />
    </div>
  );
}
