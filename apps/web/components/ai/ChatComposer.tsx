'use client';

/** The question box, with Send, or Stop while a question is running. */
import { useId, type FormEvent, type Ref } from 'react';
import { Button } from '@/components/ui/Button';
import { Textarea } from '@/components/ui/Input';
import { strings } from '@/lib/strings';

/** Mirrors the API: a question is at most 500 characters. */
const MAX_QUESTION_CHARS = 500;
/** The limit is mentioned only once a question is close to it. */
const NEAR_LIMIT_CHARS = 400;

export function ChatComposer({
  ref,
  draft,
  pending,
  onDraft,
  onAsk,
  onStop,
}: {
  ref: Ref<HTMLTextAreaElement>;
  draft: string;
  pending: boolean;
  onDraft: (draft: string) => void;
  onAsk: (question: string) => void;
  onStop: () => void;
}) {
  const id = useId();

  function onSubmit(e: FormEvent): void {
    e.preventDefault();
    onAsk(draft);
  }

  return (
    <form onSubmit={onSubmit} className="border-t border-line p-3">
      <label htmlFor={`${id}-q`} className="sr-only">
        {strings.chat.inputLabel}
      </label>
      <Textarea
        id={`${id}-q`}
        ref={ref}
        value={draft}
        maxLength={MAX_QUESTION_CHARS}
        rows={2}
        placeholder={strings.chat.placeholder}
        onChange={(e) => onDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            onAsk(draft);
          }
        }}
        className="resize-none bg-board"
      />
      <div className="mt-2 flex items-center justify-end gap-2">
        {draft.length >= NEAR_LIMIT_CHARS && (
          <span className="mr-auto text-sm text-chalk-2">{strings.chat.maxLength}</span>
        )}
        {pending ? (
          <Button size="sm" onClick={onStop}>
            {strings.chat.stop}
          </Button>
        ) : (
          <Button type="submit" variant="primary" size="sm" disabled={draft.trim().length === 0}>
            {strings.chat.send}
          </Button>
        )}
      </div>
      <p className="mt-2 text-sm text-chalk-2">{strings.chat.privacy}</p>
    </form>
  );
}
