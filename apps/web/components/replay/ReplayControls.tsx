'use client';

import { strings } from '@/lib/strings';
import { REPLAY_SPEEDS, type ReplaySpeed, type ReplayStatus } from './useReplay';

const R = strings.replay;

/**
 * Play or pause, speed, scrub, and the connection state in words. The state is text in a status
 * region (not only a colour) so a screen reader hears "reconnecting" without looking for it.
 */
export function ReplayControls({
  status,
  paused,
  speed,
  onSpeed,
  onPlay,
  onPause,
  onRestart,
  onRetry,
  scrub,
}: {
  status: ReplayStatus;
  paused: boolean;
  speed: ReplaySpeed;
  onSpeed: (s: ReplaySpeed) => void;
  onPlay: () => void;
  onPause: () => void;
  onRestart: () => void;
  onRetry: () => void;
  scrub: { count: number; index: number; clock: string; onChange: (index: number) => void };
}) {
  const finished = status === 'ended';
  return (
    <section aria-label={R.controlsLabel} className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-surface p-3">
      {finished ? (
        <button type="button" onClick={onRestart} className="rounded-md border border-line px-3 py-1.5 text-sm hover:bg-surface-raised">
          {R.restart}
        </button>
      ) : status === 'error' ? (
        <button type="button" onClick={onRetry} className="rounded-md border border-line px-3 py-1.5 text-sm hover:bg-surface-raised">
          {R.retry}
        </button>
      ) : (
        <button
          type="button"
          onClick={paused ? onPlay : onPause}
          className="rounded-md border border-line px-3 py-1.5 text-sm hover:bg-surface-raised"
        >
          {paused ? R.play : R.pause}
        </button>
      )}
      <label className="flex items-center gap-2 text-sm">
        <span className="text-ink-muted">{R.speedLabel}</span>
        <select
          value={speed}
          onChange={(e) => onSpeed(Number(e.target.value) as ReplaySpeed)}
          className="rounded-md border border-line bg-surface px-2 py-1"
        >
          {REPLAY_SPEEDS.map((s) => (
            <option key={s} value={s}>
              {R.speedOption(s)}
            </option>
          ))}
        </select>
      </label>
      <label className="flex min-w-48 flex-1 items-center gap-2 text-sm">
        <span className="sr-only">{R.scrubLabel}</span>
        <input
          type="range"
          min={0}
          max={Math.max(0, scrub.count - 1)}
          value={Math.min(scrub.index, Math.max(0, scrub.count - 1))}
          disabled={scrub.count < 2}
          onChange={(e) => scrub.onChange(Number(e.target.value))}
          aria-label={R.scrubLabel}
          aria-valuetext={R.scrubValue(scrub.clock)}
          className="w-full"
        />
      </label>
      <p role="status" data-testid="replay-status" data-status={status} className="text-sm text-ink-muted">
        {R.status[status]}
      </p>
    </section>
  );
}
