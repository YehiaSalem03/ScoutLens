'use client';

import { useState, type KeyboardEvent } from 'react';
import { usePitchCard } from '@/hooks/useCard';
import { PITCH_KINDS, type PitchKind } from '@/lib/api';
import { strings } from '@/lib/strings';
import { CardSlot } from '@/components/cards/CardSlot';
import { profileSlotCopy, profileVisual } from './profile-slot';

const CARD_ID: Record<PitchKind, string> = {
  shots: 'shot_map',
  touches: 'heatmap',
  passes: 'pass_map',
  creation: 'chances_created',
  defensive: 'defensive_map',
};

/**
 * Pitch views, one tab each. A tab fetches its card only when first opened (`enabled`), so the
 * profile does not pay for four large point sets up front; React Query keeps a visited tab so
 * switching back is instant. Arrow keys move between tabs (WAI-ARIA tabs pattern).
 */
export function PitchTabs({
  playerId,
  comp,
  dataVersion,
  playerName,
}: {
  playerId: number;
  comp: string;
  dataVersion: string;
  playerName?: string;
}) {
  const [active, setActive] = useState<PitchKind>('shots');
  const query = usePitchCard({ playerId, kind: active, comp, dataVersion, enabled: true });

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const at = PITCH_KINDS.indexOf(active);
    const next =
      e.key === 'ArrowRight'
        ? (at + 1) % PITCH_KINDS.length
        : e.key === 'ArrowLeft'
          ? (at - 1 + PITCH_KINDS.length) % PITCH_KINDS.length
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? PITCH_KINDS.length - 1
              : -1;
    if (next < 0) return;
    e.preventDefault();
    const kind = PITCH_KINDS[next];
    if (!kind) return;
    setActive(kind);
    requestAnimationFrame(() => document.getElementById(`pitch-tab-${kind}`)?.focus());
  }

  const id = CARD_ID[active];
  const state = query.data
    ? ({ state: 'ready', card: query.data } as const)
    : query.isError
      ? ({ state: 'failed' } as const)
      : ({ state: 'loading' } as const);

  return (
    <div className="space-y-3">
      <div
        role="tablist"
        aria-label={strings.profile.pitchTabsLabel}
        onKeyDown={onKeyDown}
        className="flex flex-wrap gap-2"
      >
        {PITCH_KINDS.map((kind) => (
          <button
            key={kind}
            id={`pitch-tab-${kind}`}
            role="tab"
            type="button"
            aria-selected={kind === active}
            aria-controls="pitch-panel"
            tabIndex={kind === active ? 0 : -1}
            onClick={() => setActive(kind)}
            className={`rounded-full border px-3 py-1 text-sm ${kind === active ? 'border-marker bg-marker/10 font-medium text-chalk' : 'border-line text-chalk-2 hover:bg-slate-2 hover:text-chalk'}`}
          >
            {strings.profile.pitchTabs[kind]}
          </button>
        ))}
      </div>
      <div id="pitch-panel" role="tabpanel" aria-labelledby={`pitch-tab-${active}`}>
        <CardSlot
          key={active}
          id={id}
          title={strings.profile.cardTitles[id] ?? id}
          state={state}
          onRetry={() => void query.refetch()}
          visual={(card) => profileVisual(card, playerName)}
          copy={profileSlotCopy}
        />
      </div>
    </div>
  );
}
