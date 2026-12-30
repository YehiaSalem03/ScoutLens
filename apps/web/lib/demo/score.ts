/** The fan's score out of 10. A question left unanswered scores nothing. Pure. */
export const OUT_OF = 10;

export interface FanAnswers {
  /** Whether the quickest striker was picked. */
  quickest?: boolean;
  /** The volley's xG as guessed and as measured, both in percent. */
  volley?: { guess: number; xg: number };
  /** The match Leicester went top for good after: the answer picked and the true one. */
  race?: { pick: number; truth: number };
  /** Titles in 1,000 seasons: the guess and what the first run gave. */
  titles?: { guess: number; titles: number };
}

/** Points for a guess by how close it came; `bands` are the widest miss worth 3, 2 and 1. */
function closeness(miss: number, bands: readonly [number, number, number]): number {
  const at = bands.findIndex((band) => miss <= band);
  return at < 0 ? 0 : 3 - at;
}

export function fanPoints({ quickest, volley, race, titles }: FanAnswers) {
  return {
    fastest: quickest ? 2 : 0,
    volley: volley ? closeness(Math.abs(volley.guess - volley.xg), [5, 15, 30]) : 0,
    race: race && race.pick === race.truth ? 2 : 0,
    seasons: titles ? closeness(Math.abs(titles.guess - titles.titles), [30, 100, 250]) : 0,
  };
}

export const fanScore = (answers: FanAnswers): number =>
  Object.values(fanPoints(answers)).reduce((sum, points) => sum + points, 0);
