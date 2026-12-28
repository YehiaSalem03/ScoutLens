/**
 * A result as a link says it: the route, the player picked and the xG guessed. No words and no
 * figures travel in it; the card image and the shared page read those from the data again. This
 * file is also in the demo card's code, so it takes nothing from the server.
 */
export interface ResultQuery {
  route: 'scout';
  pick: 'A' | 'B' | 'C';
  /** Whole per cent, 1 to 99; absent when the visitor did not guess. */
  guess?: number;
}

type Params = URLSearchParams | Record<string, string | string[] | undefined>;

/** Null for anything but the known keys with known values. */
export function readResult(params: Params): ResultQuery | null {
  const entries =
    params instanceof URLSearchParams ? [...params.entries()] : Object.entries(params);
  const given = new Map<string, string>();
  for (const [key, value] of entries) {
    if (value === undefined) continue;
    if (typeof value !== 'string' || given.has(key)) return null;
    given.set(key, value);
  }
  const route = given.get('route');
  const pick = given.get('pick');
  const guess = given.get('guess');
  if (route !== 'scout' || (pick !== 'A' && pick !== 'B' && pick !== 'C')) return null;
  if (guess !== undefined && !/^[1-9]\d?$/.test(guess)) return null;
  return { route, pick, ...(guess === undefined ? {} : { guess: Number(guess) }) };
}

export function resultQuery({ route, pick, guess }: ResultQuery): string {
  return new URLSearchParams({
    route,
    pick,
    ...(guess === undefined ? {} : { guess: String(guess) }),
  }).toString();
}
