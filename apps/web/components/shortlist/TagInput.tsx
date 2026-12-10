'use client';

import { useId, useState } from 'react';
import { Input } from '@/components/ui/Input';
import { strings } from '@/lib/strings';

export function TagInput({
  tags,
  onAdd,
  onRemove,
}: {
  tags: readonly string[];
  onAdd: (tag: string) => void;
  onRemove: (tag: string) => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState('');
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="text-xs text-ink-muted">
        {strings.shortlist.tags}
      </label>
      {tags.length > 0 && (
        <ul className="flex flex-wrap gap-1">
          {tags.map((t) => (
            <li
              key={t}
              className="flex items-center gap-1 rounded border border-line px-1.5 py-0.5 text-xs"
            >
              {t}
              <button
                type="button"
                aria-label={strings.shortlist.removeTag(t)}
                onClick={() => onRemove(t)}
                className="text-ink-muted hover:text-ink"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      <Input
        id={id}
        value={draft}
        placeholder={strings.shortlist.tagPlaceholder}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          onAdd(draft);
          setDraft('');
        }}
      />
    </div>
  );
}
