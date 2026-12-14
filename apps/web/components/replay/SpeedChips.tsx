'use client';

import { strings } from '@/lib/strings';
import { REPLAY_SPEEDS, type ReplaySpeed } from './replay-speed';

/**
 * The replay speeds as chips, one pressed at a time. A group of toggle buttons rather than a
 * select: three choices are faster to read and to tap when they are all in view.
 */
export function SpeedChips({
  speed,
  onSpeed,
}: {
  speed: ReplaySpeed;
  onSpeed: (s: ReplaySpeed) => void;
}) {
  return (
    <div
      role="group"
      aria-label={strings.replay.speedGroupLabel}
      className="flex items-center gap-2"
    >
      <span aria-hidden="true" className="text-base text-chalk-2">
        {strings.replay.speedLabel}
      </span>
      {REPLAY_SPEEDS.map((s) => (
        <button
          key={s}
          type="button"
          aria-pressed={s === speed}
          onClick={() => onSpeed(s)}
          className={`num min-w-12 rounded-token border px-3 py-1 text-base font-medium transition-colors duration-(--dur-1) ${
            s === speed
              ? 'border-chalk bg-chalk text-board'
              : 'border-line-strong text-chalk hover:bg-slate-2'
          }`}
        >
          {strings.replay.speedOption(s)}
        </button>
      ))}
    </div>
  );
}
