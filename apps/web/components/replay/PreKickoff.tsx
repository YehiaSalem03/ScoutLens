'use client';

import type { ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { strings } from '@/lib/strings';
import type { ReplaySpeed } from './replay-speed';
import { SpeedChips } from './SpeedChips';

const P = strings.replay.preKickoff;

/** A plain play triangle: one path is lighter than a library icon for the one button that needs it. */
function PlayGlyph() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor" className="size-4">
      <path d="M6 4l14 8-14 8z" />
    </svg>
  );
}

/**
 * Where a replay opens: the final score, the key moments and both starting line-ups (drawn on the
 * server and passed in, so the line-up drawing is not client code) with one button to watch the
 * full match. Nothing streams until it is pressed, so the page never opens on empty charts and a
 * visit that only wants a moment or the line-ups costs no replay slot.
 */
export function PreKickoff({
  score,
  moments,
  stats,
  boards,
  speed,
  onSpeed,
  onStart,
}: {
  score: ReactNode;
  /** The match's key moments, right after the score. */
  moments?: ReactNode;
  /** The full-time stats panel, drawn on the server, under the score. */
  stats?: ReactNode;
  boards: ReactNode;
  speed: ReplaySpeed;
  onSpeed: (s: ReplaySpeed) => void;
  onStart: () => void;
}) {
  return (
    <div data-testid="pre-kickoff" className="space-y-6">
      {score}
      {moments}
      {stats}
      <div data-demo="kickoff" className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <Button
          variant="primary"
          onClick={onStart}
          data-demo="watch-match"
          icon={<PlayGlyph />}
          className="motion-safe:animate-[sl-play-pulse_1.6s_ease-in-out_3]"
        >
          {P.play}
        </Button>
        <SpeedChips speed={speed} onSpeed={onSpeed} />
      </div>
      <p className="max-w-prose text-base text-chalk-2">{P.intro}</p>
      {boards}
    </div>
  );
}
