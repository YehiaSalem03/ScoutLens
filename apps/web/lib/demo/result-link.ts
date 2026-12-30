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
  /** The match the fan said Leicester went top for good after. */
  race?: number;
  /** The fan's guess at Leicester's titles in 1,000 seasons. */
  titles?: number;
  /** The fan's own club. */
  club?: number;
}

/** The fan's own keys, with the values each can take; the data checks them again. */
const FAN_NUMBERS = {
  race: /^([1-9]|[12]\d|3[0-8])$/,
  titles: /^(0|[1-9]\d{0,2}|1000)$/,
  club: /^[1-9]\d{0,8}$/,
} as const;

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
  const numbers: Partial<Record<keyof typeof FAN_NUMBERS, number>> = {};
  for (const key of ['race', 'titles', 'club'] as const) {
    const value = given.get(key);
    if (value === undefined) continue;
    if (route !== 'fan' || !FAN_NUMBERS[key].test(value)) return null;
    numbers[key] = Number(value);
  }
  return {
    route,
    pick,
    ...(isChoice(mark) ? { mark } : {}),
    ...(isStriker(quick) ? { quick } : {}),
    ...(guess === undefined ? {} : { guess: Number(guess) }),
    ...numbers,
  };
}

export function resultQuery({
  route,
  pick,
  mark,
  quick,
  guess,
  race,
  titles,
  club,
}: ResultQuery): string {
  return new URLSearchParams({
    route,
    pick,
    ...(mark === undefined ? {} : { mark }),
    ...(quick === undefined ? {} : { quick }),
    ...(guess === undefined ? {} : { guess: String(guess) }),
    ...(race === undefined ? {} : { race: String(race) }),
    ...(titles === undefined ? {} : { titles: String(titles) }),
    ...(club === undefined ? {} : { club: String(club) }),
  }).toString();
}
