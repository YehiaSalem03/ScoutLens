'use client';

/** The live ball, and below lg the switch to the shot map that shares its slot. */
import { useState } from 'react';
import { ShotMap } from '@/components/pitch/ShotMap';
import type { ReplayFrame } from '@/lib/api';
import { strings } from '@/lib/strings';
import { LiveBallPitch } from './LiveBallPitch';
import type { shotRows, Side } from './replay-model';
import type { ReplaySpeed } from './useReplay';

const R = strings.replay;

export function LivePanel({
  frames: view,
  speed,
  teamNames,
  shots,
}: {
  frames: ReplayFrame[];
  speed: ReplaySpeed;
  teamNames: Record<Side, string>;
  shots: ReturnType<typeof shotRows>;
}) {
  // Below lg the live pitch and the shot map share one slot; from lg up both are shown.
  const [pitchView, setPitchView] = useState<'live' | 'shots'>('live');
  return (
    <section
      aria-labelledby="live-title"
      data-testid="live-section"
      data-demo="replay-live"
      className="space-y-2 rounded-board border border-line bg-slate p-4 lg:col-span-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="live-title" className="text-lg">
          {R.live.title}
        </h2>
        <div
          role="group"
          aria-label={R.live.toggleLabel}
          className="flex items-center gap-2 lg:hidden"
        >
          {(
            [
              ['live', R.live.showLive],
              ['shots', R.live.showShots],
            ] as const
          ).map(([view, label]) => (
            <button
              key={view}
              type="button"
              aria-pressed={pitchView === view}
              onClick={() => setPitchView(view)}
              className={`rounded-token border px-3 py-1 text-base font-medium transition-colors duration-(--dur-1) ${
                pitchView === view
                  ? 'border-chalk bg-chalk text-board'
                  : 'border-line-strong text-chalk hover:bg-slate-2'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className={pitchView === 'live' ? undefined : 'hidden lg:block'}>
        <LiveBallPitch frames={view} speed={speed} teamNames={teamNames} />
      </div>
      {pitchView === 'shots' && (
        <div className="lg:hidden" data-testid="live-section-shots">
          <ShotMap rows={shots} crop="full" />
          <p className="text-sm text-chalk-2">{R.shotsCaveat}</p>
        </div>
      )}
    </section>
  );
}
