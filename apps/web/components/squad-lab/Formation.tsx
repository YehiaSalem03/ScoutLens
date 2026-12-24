'use client';

import { useDroppable } from '@dnd-kit/core';
import { shortName } from '@scoutlens/shared';
import { m } from 'motion/react';
import { MagnetToken, initialsOf } from '@/components/ui/MagnetToken';
import { cn } from '@/components/ui/cn';
import type { LineupSlot, SquadLineup } from '@/lib/api';
import { displayName, slotName } from '@/lib/format';
import { spring } from '@/lib/motion';
import { strings } from '@/lib/strings';
import { Term } from '@/components/ui/Term';
import { Pitch, SlotLabel } from './Pitch';

function Slot({
  slot,
  incomingName,
  selected,
  placed,
  onSelect,
}: {
  slot: LineupSlot;
  incomingName: string | null;
  selected: boolean;
  /** The visitor has just put this player here, so his magnet settles in. */
  placed: boolean;
  onSelect: () => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: slot.slot_id });
  const T = strings.squadLab;
  const slotCode = slotName(slot.slot_id);
  const name = slot.player ? displayName(slot.player) : null;
  return (
    <button
      ref={setNodeRef}
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      title={slot.player && slot.player.name !== name ? slot.player.name : undefined}
      data-testid={`slot-${slot.slot_id}`}
      style={{ left: `${slot.x}%`, top: `${slot.y}%` }}
      className={cn(
        'absolute flex w-20 -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1 rounded-ctl py-1 outline-none sm:w-24 sm:px-1',
        'focus-visible:ring-2 focus-visible:ring-magnet-blue focus-visible:ring-offset-2 focus-visible:ring-offset-slate-2',
        selected && 'ring-2 ring-chalk ring-offset-2 ring-offset-slate-2',
        isOver && 'sl-drop-target',
      )}
    >
      <span className="sr-only">
        {[slotCode, name ?? T.slotEmpty, incomingName && T.slotAssigned(incomingName)]
          .filter(Boolean)
          .join(' ')}
      </span>
      <span className="relative">
        {slot.player && name ? (
          <MagnetToken name="" initials={initialsOf(name)} tone="red" size="md" />
        ) : (
          <span
            aria-hidden="true"
            className="block size-11 rounded-token border-2 border-dashed border-line-strong"
          />
        )}
        {incomingName && (
          <m.span
            key={incomingName}
            className="absolute -right-4 -top-3"
            initial={placed ? { scale: 1.35, y: -8 } : false}
            animate={{ scale: 1, y: 0 }}
            transition={spring.magnet}
          >
            <MagnetToken name="" initials={initialsOf(incomingName)} tone="blue" size="sm" />
          </m.span>
        )}
      </span>
      <SlotLabel
        full={name ?? T.slotEmpty}
        short={slot.player ? shortName(slot.player) : T.slotEmpty}
      />
      {incomingName && (
        <SlotLabel
          full={T.slotAssigned(incomingName)}
          short={T.slotAssigned(shortName({ name: incomingName }))}
          className="text-magnet-blue"
          testId={`incoming-${slot.slot_id}`}
        />
      )}
    </button>
  );
}

/**
 * The drawn formation: magnets on a pitch, each slot a drop target and a button. Layout comes from
 * the API (the slot x/y), so the screen never decides which shape a team plays; the API labels it
 * a display layout. Red is the player in the slot, blue the one coming in.
 */
export function Formation({
  lineup,
  incomingBySlot,
  selected,
  placed = null,
  onSelect,
}: {
  lineup: SquadLineup;
  incomingBySlot: Readonly<Record<string, string>>;
  selected: string | null;
  /** The slot the visitor last filled. */
  placed?: string | null;
  onSelect: (slotId: string) => void;
}) {
  return (
    <section aria-label={strings.squadLab.formationLabel(lineup.formation)} className="space-y-2">
      <p className="text-base text-chalk-2">
        <Term id="formation">{strings.squadLab.formationLabel(lineup.formation)}</Term>
      </p>
      <Pitch>
        {lineup.slots.map((slot) => (
          <Slot
            key={slot.slot_id}
            slot={slot}
            incomingName={incomingBySlot[slot.slot_id] ?? null}
            selected={selected === slot.slot_id}
            placed={placed === slot.slot_id}
            onSelect={() => onSelect(slot.slot_id)}
          />
        ))}
      </Pitch>
      {lineup.caveats.map((c) => (
        <p key={c} className="text-sm text-chalk-2">
          {c}
        </p>
      ))}
    </section>
  );
}
