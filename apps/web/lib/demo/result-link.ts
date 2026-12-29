/**
 * A result as a link says it: the route, the three-way choice made and what was guessed. No words
 * and no figures travel in it; the card image and the shared page read those from the data again.
 * This file is also in the demo card's code, so it takes nothing from the server.
 */
export interface ResultQuery {
  route: 'scout' | 'analyst' | 'fan';
  /** The scout's player, the analyst's plan, or the fan's vote: A for skill, B for luck. */
  pick: 'A' | 'B' | 'C';
  /** The man the analyst marked. */
  mark?: 'A' | 'B' | 'C';
  /** The striker the fan said was quickest. */
  quick?: 'A' | 'B' | 'C' | 'D';
  /** An xG in whole per cent, or the analyst's points, 1 to 99; absent without a guess. */
  guess?: number;
}

type Params = URLSearchParams | Record<string, string | string[] | undefined>;

const isChoice = (value: string | undefined): value is ResultQuery['pick'] =>
  value === 'A' || value === 'B' || value === 'C';

const isStriker = (value: string | undefined): value is NonNullable<ResultQuery['quick']> =>
  isChoice(value) || value === 'D';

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
  const quick = given.get('quick');
  const guess = given.get('guess');
  if ((route !== 'scout' && route !== 'analyst' && route !== 'fan') || !isChoice(pick)) return null;
  if (route === 'fan' && pick === 'C') return null;
  if (mark !== undefined && (route !== 'analyst' || !isChoice(mark))) return null;
  if (quick !== undefined && (route !== 'fan' || !isStriker(quick))) return null;
  if (guess !== undefined && !/^[1-9]\d?$/.test(guess)) return null;
  return {
    route,
    pick,
    ...(isChoice(mark) ? { mark } : {}),
    ...(isStriker(quick) ? { quick } : {}),
    ...(guess === undefined ? {} : { guess: Number(guess) }),
  };
}

export function resultQuery({ route, pick, mark, quick, guess }: ResultQuery): string {
  return new URLSearchParams({
    route,
    pick,
    ...(mark === undefined ? {} : { mark }),
    ...(quick === undefined ? {} : { quick }),
    ...(guess === undefined ? {} : { guess: String(guess) }),
  }).toString();
}
