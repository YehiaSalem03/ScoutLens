/**
 * A result as a link says it: the route, the three-way choice made and what was guessed. No words
 * and no figures travel in it; the card image and the shared page read those from the data again.
 * This file is also in the demo card's code, so it takes nothing from the server.
 */
export interface ResultQuery {
  route: 'scout' | 'analyst';
  /** The scout's player, or the analyst's plan. */
  pick: 'A' | 'B' | 'C';
  /** The man the analyst marked. */
  mark?: 'A' | 'B' | 'C';
  /** The scout's xG in whole per cent, or the analyst's points, 1 to 99; absent without a guess. */
  guess?: number;
}

type Params = URLSearchParams | Record<string, string | string[] | undefined>;

const isChoice = (value: string | undefined): value is ResultQuery['pick'] =>
  value === 'A' || value === 'B' || value === 'C';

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
  const mark = given.get('mark');
  const guess = given.get('guess');
  if ((route !== 'scout' && route !== 'analyst') || !isChoice(pick)) return null;
  if (mark !== undefined && (route !== 'analyst' || !isChoice(mark))) return null;
  if (guess !== undefined && !/^[1-9]\d?$/.test(guess)) return null;
  return {
    route,
    pick,
    ...(isChoice(mark) ? { mark } : {}),
    ...(guess === undefined ? {} : { guess: Number(guess) }),
  };
}

export function resultQuery({ route, pick, mark, guess }: ResultQuery): string {
  return new URLSearchParams({
    route,
    pick,
    ...(mark === undefined ? {} : { mark }),
    ...(guess === undefined ? {} : { guess: String(guess) }),
  }).toString();
}
