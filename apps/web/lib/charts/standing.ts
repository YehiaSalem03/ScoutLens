/**
 * Where a percentile puts a player among the players it is ranked with, in words. "1st percentile"
 * beside "68.4%" reads like a fault, so a label names the place near either end and the share of
 * the pool between them.
 *
 * The percentile is mid-rank, (players behind him + half of those level with him) / pool, so
 * percentile x pool ends in .5 for a player on his own and is whole for an even tie. An odd tie of
 * three or more looks like a player on his own, except at a figure nobody can pass (0, or 100%),
 * where the size of the tie follows from the percentile.
 */
import { BALL_SPEED, metricById } from '@scoutlens/shared';
import { strings } from '@/lib/strings';

/** Places from either end that are named. */
const PLACES_NAMED = 3;

/** Metrics whose figure can go below nothing, so a 0 is not their lowest. */
const SIGNED = /^(shot_placement|xt_added|gk_goals_prevented|vaep)/;

export interface Standing {
  /** The end of the figure's order he is near, or null between them. */
  end: 'low' | 'high' | null;
  /** 1 = the very end; meaningless between the ends. */
  place: number;
  joint: boolean;
  /** Share of the pool he does better than, 0 to 100. */
  behind: number;
}

export function standing(
  percentile: number,
  pool: number,
  {
    lowerIsBetter = false,
    atFloor = false,
    atCeiling = false,
  }: { lowerIsBetter?: boolean; atFloor?: boolean; atCeiling?: boolean } = {},
): Standing {
  const good = (percentile / 100) * pool;
  // The same position counted in the figure's order, which runs the other way when low is good.
  const figure = lowerIsBetter ? pool - good : good;
  const halves = Math.round(2 * figure);
  const level = Math.max(
    1,
    atFloor ? halves : atCeiling ? 2 * pool - halves : halves % 2 === 0 ? 2 : 1,
  );
  const fromLow = Math.round(figure - level / 2) + 1;
  const fromHigh = Math.round(pool - figure - level / 2) + 1;
  const place = Math.min(fromLow, fromHigh);
  return {
    end: place > PLACES_NAMED ? null : fromLow <= fromHigh ? 'low' : 'high',
    place,
    joint: level > 1,
    behind: Math.round((Math.max(0, good - level / 2) / pool) * 100),
  };
}

/** The words of a point on a radar; `figure` is the value shown beside them, when there is one. */
export function radarStanding({
  metricId,
  percentile,
  pool,
  poolLabel,
  figure,
  unit,
}: {
  metricId: string;
  percentile: number;
  pool: number;
  poolLabel: string;
  figure: number | null;
  unit: string;
}): string {
  const speed = metricId === BALL_SPEED.id;
  const polarity = metricById(metricId)?.polarity;
  const s = standing(percentile, pool, {
    lowerIsBetter: polarity === 'lower_better',
    atFloor: figure === 0 && !SIGNED.test(metricId),
    atCeiling: figure === 100 && unit === '%',
  });
  const S = strings.pitch.standing;
  if (s.end) {
    const word = (speed ? S.speedEnds : S.ends)[s.end];
    return S.place(word, s.place, s.joint, poolLabel);
  }
  const verb = speed ? S.quicker : polarity === 'neutral' ? S.higher : S.better;
  return S.than(verb, s.behind, poolLabel);
}

/**
 * Speed on the ball as a sentence's end, "quicker than 87% of 31 strikers". The very first and last
 * read as a place: "quicker than 97%" undersells the quickest, and "than 0%" says nothing.
 */
export function quicknessWords(percentile: number, pool: number, poolLabel: string): string {
  const s = standing(percentile, pool);
  const S = strings.pitch.standing;
  if (!s.end || s.place > 1) return S.than(S.quicker, s.behind, poolLabel);
  const word = S.speedEnds[s.end];
  return S.place(s.joint ? word : `the ${word}`, 1, s.joint, poolLabel);
}
