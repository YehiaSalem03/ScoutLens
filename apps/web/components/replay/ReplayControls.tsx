'use client';

import { Button } from '@/components/ui/Button';
import { strings } from '@/lib/strings';
import type { ReplaySpeed } from './replay-speed';
import { SpeedChips } from './SpeedChips';
import type { ReplayStatus } from './useReplay';

const R = strings.replay;

/**
 * Play or pause, speed, the match clock, and the connection state in words. The state is text in
 * a status region (not only a colour) so a screen reader hears "reconnecting" without looking
 * for it.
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
    <section
      aria-label={R.controlsLabel}
      className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-board border border-line bg-slate p-3"
    >
      {finished ? (
        <Button onClick={onRestart}>{R.restart}</Button>
      ) : status === 'error' ? (
        <Button onClick={onRetry}>{R.retry}</Button>
      ) : (
        <Button variant="primary" onClick={paused ? onPlay : onPause}>
          {paused ? R.play : R.pause}
        </Button>
      )}
      <SpeedChips speed={speed} onSpeed={onSpeed} />
      <p
        role="status"
        data-testid="replay-status"
        data-status={status}
        className="text-base text-chalk-2"
      >
        {R.status[status]}
      </p>
      <label className="flex w-full items-center gap-3 text-base">
        <span className="shrink-0 text-chalk-2">{R.clockLabel}</span>
        <input
          type="range"
          min={0}
          max={Math.max(0, scrub.count - 1)}
          value={Math.min(scrub.index, Math.max(0, scrub.count - 1))}
          disabled={scrub.count < 2}
          onChange={(e) => scrub.onChange(Number(e.target.value))}
          aria-label={R.scrubLabel}
          aria-valuetext={R.scrubValue(scrub.clock)}
          className="w-full accent-marker"
        />
      </label>
    </section>
  );
}
