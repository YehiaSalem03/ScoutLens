/**
 * Match-outcome probabilities from shot xG.
 *
 * Design position: the headline xPts is EXACT. Each shot is an independent Bernoulli(xG),
 * so a team's goals follow a Poisson-binomial distribution, and the two teams' goals are
 * independent given their shots. Convolving the shots (O(n^2)) is cheap for n <= ~40 and
 * avoids the Poisson approximation's known bias: it treats 20 half-chances like 2 certain
 * ones, which fattens the tails and understates the draw probability. The Poisson-on-total
 * version is kept only as a comparison column (PLAN §9 xPts row), never as the headline.
 * Own goals are not chance-driven by the beneficiary's shots, so they enter as a fixed
 * shift of the beneficiary's goal count.
 */

export interface OutcomeProbs {
  win: number;
  draw: number;
  loss: number;
}

/** P(goals = k) for k = 0..n over independent shots with the given scoring probabilities. */
export function poissonBinomial(probabilities: readonly number[]): number[] {
  let dist = [1];
  for (const raw of probabilities) {
    // A model can drift marginally outside [0, 1] on extreme inputs; a probability outside it
    // would make the distribution negative and every downstream figure meaningless.
    const p = Math.min(1, Math.max(0, raw));
    const next = new Array<number>(dist.length + 1).fill(0);
    dist.forEach((mass, k) => {
      next[k] = (next[k] ?? 0) + mass * (1 - p);
      next[k + 1] = (next[k + 1] ?? 0) + mass * p;
    });
    dist = next;
  }
  return dist;
}

/** The same distribution moved up by `goals` certain goals (own goals credited to the team). */
export function shiftGoals(dist: readonly number[], goals: number): number[] {
  return [...new Array<number>(Math.max(0, goals)).fill(0), ...dist];
}

/** Win/draw/loss for team A from two independent goal distributions. */
export function outcomeProbs(a: readonly number[], b: readonly number[]): OutcomeProbs {
  let win = 0;
  let draw = 0;
  let loss = 0;
  a.forEach((pa, i) => {
    b.forEach((pb, j) => {
      const joint = pa * pb;
      if (i > j) win += joint;
      else if (i === j) draw += joint;
      else loss += joint;
    });
  });
  return { win, draw, loss };
}

export function expectedPoints(p: OutcomeProbs): number {
  return 3 * p.win + p.draw;
}

/** Poisson pmf for 0..maxGoals with the tail mass folded into the last bucket. */
export function poissonPmf(lambda: number, maxGoals: number): number[] {
  const pmf: number[] = [];
  let term = Math.exp(-lambda);
  let sum = 0;
  for (let k = 0; k < maxGoals; k++) {
    pmf.push(term);
    sum += term;
    term = (term * lambda) / (k + 1);
  }
  pmf.push(Math.max(0, 1 - sum));
  return pmf;
}

/** The comparison model: independent Poisson goal totals with means `lambdaA`, `lambdaB` (xG + own goals). */
export function poissonTotalOutcome(
  lambdaA: number,
  lambdaB: number,
  maxGoals: number,
): OutcomeProbs {
  return outcomeProbs(poissonPmf(lambdaA, maxGoals), poissonPmf(lambdaB, maxGoals));
}
