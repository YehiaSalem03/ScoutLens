'use client';

/**
 * Drives one replay from an EventSource.
 *
 * Design position: the server stream is stateless, so every pause, speed change and focus change
 * is "close this connection, open a new one from the next event". The browser keeps the frames,
 * the server keeps nothing. Two rules:
 *  - `from` is always last received idx + 1, so reconnecting never repeats or skips an event.
 *  - the effect cleanup closes the source, so leaving the page (or changing speed) cannot leave a
 *    stream running; the API counts open streams per IP and refuses the fifth.
 * EventSource reconnects on its own after a dropped connection and resends `Last-Event-ID`, which
 * the API honours over `from`; `readyState` tells that retry (CONNECTING) from a dead stream (CLOSED).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReplayFrame } from '@/lib/api';

export type ReplayStatus = 'connecting' | 'live' | 'paused' | 'ended' | 'reconnecting' | 'error';
export {
  DEFAULT_REPLAY_SPEED,
  parseReplaySpeed,
  REPLAY_SPEEDS,
  type ReplaySpeed,
} from './replay-speed';
import type { ReplaySpeed } from './replay-speed';

/** The slice of EventSource the hook uses, so a test can supply a scripted one. */
export interface ReplaySource {
  readonly readyState: number;
  onopen: ((e: Event) => void) | null;
  onmessage: ((e: MessageEvent<string>) => void) | null;
  onerror: ((e: Event) => void) | null;
  addEventListener(type: 'end', listener: () => void): void;
  close(): void;
}
export type ReplaySourceFactory = (url: string) => ReplaySource;

const CLOSED = 2;

export function replayUrl(
  matchId: number,
  from: number,
  speed: number,
  focusPlayer: number | null,
): string {
  const q = new URLSearchParams({ from: String(from), speed: String(speed) });
  if (focusPlayer !== null) q.set('focusPlayer', String(focusPlayer));
  return `/api/matches/${matchId}/replay?${q.toString()}`;
}

const browserSource: ReplaySourceFactory = (url) => new EventSource(url) as unknown as ReplaySource;

export interface UseReplay {
  frames: ReplayFrame[];
  status: ReplayStatus;
  paused: boolean;
  play(): void;
  pause(): void;
  retry(): void;
  restart(): void;
}

export function useReplay(opts: {
  matchId: number;
  speed: ReplaySpeed;
  focusPlayer: number | null;
  factory?: ReplaySourceFactory;
}): UseReplay {
  const { matchId, speed, focusPlayer } = opts;
  const factory = opts.factory ?? browserSource;
  const [frames, setFrames] = useState<ReplayFrame[]>([]);
  const [status, setStatus] = useState<ReplayStatus>('connecting');
  const [paused, setPaused] = useState(false);
  const [ended, setEnded] = useState(false);
  const [run, setRun] = useState(0);
  const lastIdx = useRef(0);

  useEffect(() => {
    if (paused || ended) return;
    setStatus('connecting');
    const source = factory(
      replayUrl(matchId, lastIdx.current === 0 ? 0 : lastIdx.current + 1, speed, focusPlayer),
    );
    source.onopen = () => setStatus('live');
    source.onmessage = (e) => {
      try {
        const frame = JSON.parse(e.data) as ReplayFrame;
        lastIdx.current = frame.idx;
        setFrames((prev) => [...prev, frame]);
        setStatus('live');
      } catch {
        source.close();
        setStatus('error');
      }
    };
    source.addEventListener('end', () => {
      // Without this close the browser would reconnect and the server would end the stream again, forever.
      source.close();
      setEnded(true);
      setStatus('ended');
    });
    source.onerror = () => {
      if (source.readyState === CLOSED) {
        setStatus('error');
      } else {
        setStatus('reconnecting');
      }
    };
    return () => source.close();
  }, [matchId, speed, focusPlayer, paused, ended, run, factory]);

  const play = useCallback(() => setPaused(false), []);
  const pause = useCallback(() => {
    setPaused(true);
    setStatus('paused');
  }, []);
  const retry = useCallback(() => setRun((n) => n + 1), []);
  const restart = useCallback(() => {
    lastIdx.current = 0;
    setFrames([]);
    setEnded(false);
    setPaused(false);
    setRun((n) => n + 1);
  }, []);

  return useMemo(
    () => ({
      frames,
      status: paused && !ended ? 'paused' : status,
      paused,
      play,
      pause,
      retry,
      restart,
    }),
    [frames, status, paused, ended, play, pause, retry, restart],
  );
}
