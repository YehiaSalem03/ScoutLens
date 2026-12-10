'use client';

import { useDroppable } from '@dnd-kit/core';
import type { LineupSlot, SquadLineup } from '@/lib/api';
import { displayName, slotName } from '@/lib/format';
import { strings } from '@/lib/strings';

function Slot({
  slot,
  incomingName,
  selected,
  onSelect,
}: {
  slot: LineupSlot;
  incomingName: string | null;
  selected: boolean;
  onSelect: () => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: slot.slot_id });
  const T = strings.squadLab;
  const slotCode = slotName(slot.slot_id);
  return (
    <button
      ref={setNodeRef}
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      aria-label={T.slotLabel(
        [
          slotCode,
          slot.player ? displayName(slot.player) : T.slotEmpty,
          incomingName ? T.slotAssigned(incomingName) : null,
        ]
          .filter(Boolean)
          .join(' '),
        slot.label,
      )}
      data-testid={`slot-${slot.slot_id}`}
      style={{ left: `${slot.x}%`, top: `${slot.y}%` }}
      className={`absolute w-28 -translate-x-1/2 -translate-y-1/2 rounded-md border bg-surface p-1.5 text-center text-xs shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
        isOver || selected ? 'border-brand-500' : 'border-line'
      }`}
    >
      <span className="block text-[10px] uppercase tracking-wide text-ink-muted">{slotCode}</span>{' '}
      <span className="block truncate font-medium">
        {slot.player ? displayName(slot.player) : T.slotEmpty}
      </span>
      {incomingName && ' '}
      {incomingName && (
        <span
          className="mt-0.5 block truncate rounded bg-brand-500/15 px-1 text-brand-500"
          data-testid={`incoming-${slot.slot_id}`}
        >
          {T.slotAssigned(incomingName)}
        </span>
      )}
    </button>
  );
}

/**
 * The drawn formation: slots are drop targets and buttons. Layout comes from the API (the slot
 * x/y), so the screen never decides which shape a team plays; the API labels it a display layout.
 */
export function Formation({
  lineup,
  incomingBySlot,
  selected,
  onSelect,
}: {
  lineup: SquadLineup;
  incomingBySlot: Readonly<Record<string, string>>;
  selected: string | null;
  onSelect: (slotId: string) => void;
}) {
  return (
    <section aria-label={strings.squadLab.formationLabel(lineup.formation)} className="space-y-2">
      <p className="text-sm text-ink-muted">{strings.squadLab.formationLabel(lineup.formation)}</p>
      <div className="relative mx-auto aspect-[3/4] w-full max-w-xl rounded-lg border border-line bg-surface-raised">
        {lineup.slots.map((slot) => (
          <Slot
            key={slot.slot_id}
            slot={slot}
            incomingName={incomingBySlot[slot.slot_id] ?? null}
            selected={selected === slot.slot_id}
            onSelect={() => onSelect(slot.slot_id)}
          />
        ))}
      </div>
      {lineup.caveats.map((c) => (
        <p key={c} className="text-xs text-ink-muted">
          {c}
        </p>
      ))}
    </section>
  );
}
