/**
 * How hard a question is, which decides the model that writes its answer.
 *
 * Design position: medium is the rule. Its model is strong and has a daily allowance of its own,
 * while the two models kept for hard questions run out first. An easy answer only reads figures
 * out, and the looking-up model says so in the reply that ends its lookups, at no extra request.
 * It is a light model, so the wording of the question can move its rating up, never down. Only a
 * request for advice, or for an opinion no figure settles, is hard, and the wording alone decides
 * that: the light model called too much hard.
 */
import { HARD_MODELS, MEDIUM_MODEL } from '../limits';

export type Difficulty = 'easy' | 'medium' | 'hard';

/** The strong models that may write for a question that is not easy, in the order they are asked. */
export function strongModelsFor(difficulty: Difficulty): readonly string[] {
  return difficulty === 'hard' ? HARD_MODELS.value : [MEDIUM_MODEL.value];
}

export const DONE_MARKS: Readonly<Record<Exclude<Difficulty, 'hard'>, string>> = {
  easy: 'DONE EASY',
  medium: 'DONE MEDIUM',
};

/** Asks what to do: whom to sign, how to replace someone, how to play against a team. */
const ASKS_ADVICE =
  /\b(?:should|how (?:do|can|could|would) we|replac(?:e|es|ing|ements?)|recommend\w*|sign(?:ing)?|buy)\b/i;

/** Asks what the figures say or why, so reading them out is not enough. */
const NEEDS_SUMMING_UP =
  /\b(?:compare[ds]?|comparison|versus|vs|explain|scouting|strengths?|weak\w*|why|how come|better|worth|sustain\w*|improve|find me|looking for|i need|we need)\b/i;

/** Asks for an opinion no single figure settles. */
const ASKS_OPINION = /\b(?:under-?rated|over-?rated|best value|hidden gems?|most improved)\b/i;
const DODGES =
  /\b(?:cannot|can't|can not|could not|unable to|not possible|impossible)\b|\b(?:no|not|n't)\b[^.]{0,40}\b(?:contain|include|metrics?|data|evidence|ratings?)\b/i;

/** The first sentence says it cannot be judged, where the reader asked for a judgement. */
export function dodges(question: string, draft: string): boolean {
  return ASKS_OPINION.test(question) && DODGES.test(draft.trim().split('\n')[0] ?? '');
}

/** Results from this many lookups take some putting together, so reading them out is not enough. */
const MANY_RESULTS = 3;

export function difficultyOf(question: string, reply: string, results: number): Difficulty {
  if (ASKS_ADVICE.test(question) || ASKS_OPINION.test(question)) return 'hard';
  const readsOut = /^\W*done\W+easy\b/i.test(reply) && results > 0 && results < MANY_RESULTS;
  return readsOut && !NEEDS_SUMMING_UP.test(question) ? 'easy' : 'medium';
}
