'use client';

/** The rows above the conversation: the title, the framing and the card in focus. */
import { X } from 'lucide-react';
import { Button, IconButton } from '@/components/ui/Button';
import { DialogClose, DialogTitle } from '@/components/ui/Dialog';
import type { ChatFocus, ChatPersona } from '@/lib/api';
import { strings } from '@/lib/strings';

const PERSONAS: readonly ChatPersona[] = ['scouting', 'opposition', 'match', 'season'];

export function ChatHeader({ started, onClear }: { started: boolean; onClear: () => void }) {
  return (
    <header className="flex items-start justify-between gap-2 border-b border-line p-3">
      <div>
        <DialogTitle className="type-display text-lg">{strings.chat.title}</DialogTitle>
        {/* Said before the first question; after it the room goes to the answers. */}
        {!started && <p className="text-sm text-chalk-2">{strings.chat.subtitle}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {started && (
          <Button variant="ghost" size="sm" onClick={onClear}>
            {strings.chat.clear}
          </Button>
        )}
        <DialogClose asChild>
          <IconButton label={strings.chat.close}>
            <X aria-hidden="true" className="size-5" />
          </IconButton>
        </DialogClose>
      </div>
    </header>
  );
}

export function PersonaPicker({
  persona,
  onPick,
}: {
  persona: ChatPersona;
  onPick: (persona: ChatPersona) => void;
}) {
  return (
    <div
      role="group"
      aria-label={strings.chat.personaLabel}
      className="flex flex-wrap items-center gap-1 border-b border-line px-2 py-2"
    >
      <span className="text-sm text-chalk-2">{strings.chat.personaLabel}</span>
      {PERSONAS.map((p) => (
        <Button
          key={p}
          size="sm"
          variant={p === persona ? 'primary' : 'secondary'}
          aria-pressed={p === persona}
          onClick={() => onPick(p)}
        >
          {strings.chat.personas[p]}
        </Button>
      ))}
    </div>
  );
}

export function FocusChip({ focus, onRemove }: { focus: ChatFocus; onRemove: () => void }) {
  return (
    <div className="flex items-center gap-2 border-b border-line px-3 py-2">
      <span
        data-testid="chat-focus"
        className="min-w-0 rounded-ctl border border-line-strong px-2 py-0.5 text-sm break-words text-chalk"
      >
        {strings.chat.askAbout.chip(focus.title)}
      </span>
      <IconButton label={strings.chat.askAbout.removeChip(focus.title)} onClick={onRemove}>
        <X aria-hidden="true" className="size-4" />
      </IconButton>
    </div>
  );
}
