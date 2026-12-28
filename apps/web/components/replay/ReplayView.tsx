'use client';

import { useState, type ReactNode } from 'react';
import type { MatchDetail, MatchStats } from '@/lib/api';
import { PreKickoff } from './PreKickoff';
import { ReplayStage } from './ReplayStage';
import { DEFAULT_REPLAY_SPEED, type ReplaySourceFactory, type ReplaySpeed } from './useReplay';

/**
 * The replay screen (client). It opens on the pre-kick-off board and mounts the stream only once
 * "Watch the full match" is pressed: the stream is `ReplayStage`, which owns `useReplay`, so a
 * visit that only looks at the line-ups never opens a replay connection.
 */
export function ReplayView({
  match,
  factory,
  initialSpeed = DEFAULT_REPLAY_SPEED,
  initialFrom = 0,
  score,
  moments,
  fullTime,
  boards,
  stats = null,
}: {
  match: MatchDetail;
  factory?: ReplaySourceFactory;
  initialSpeed?: ReplaySpeed;
  /** Event index to open the replay at, from a `?from=` link. */
  initialFrom?: number;
  /** The pre-kick-off final score, full-time stats panel and line-ups, drawn on the server. */
  score: ReactNode;
  moments?: ReactNode;
  fullTime?: ReactNode;
  boards: ReactNode;
  /** Final figures of the match: the player table switches to them at full time. */
  stats?: MatchStats | null;
}) {
  const [speed, setSpeed] = useState<ReplaySpeed>(initialSpeed);
  // A link to one moment (?from=) skips the pre-kick-off screen: the visitor came to watch that action.
  const [started, setStarted] = useState(initialFrom > 0);
  return started ? (
    <ReplayStage
      match={match}
      factory={factory}
      speed={speed}
      onSpeed={setSpeed}
      stats={stats}
      startFrom={initialFrom}
    />
  ) : (
    <PreKickoff
      score={score}
      moments={moments}
      stats={fullTime}
      boards={boards}
      speed={speed}
      onSpeed={setSpeed}
      onStart={() => setStarted(true)}
    />
  );
}
