/** Replay speeds. Kept out of the client hook module so the server page can parse `?speed=`. */
export const REPLAY_SPEEDS = [1, 5, 20] as const;
export type ReplaySpeed = (typeof REPLAY_SPEEDS)[number];
/** A 90-minute watch at 1x is not a demo: open at 5x. */
export const DEFAULT_REPLAY_SPEED: ReplaySpeed = 5;

/** `?speed=` from the URL; anything that is not an offered speed falls back to the default. */
export function parseReplaySpeed(raw: string | string[] | undefined | null): ReplaySpeed {
  const n = Number(Array.isArray(raw) ? raw[0] : raw);
  return (REPLAY_SPEEDS as readonly number[]).includes(n)
    ? (n as ReplaySpeed)
    : DEFAULT_REPLAY_SPEED;
}
