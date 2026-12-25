/**
 * How hard a question is, which decides the model that writes its answer.
 *
 * Design position: the strong models allow few requests a day and take longer, so each kind of
 * question goes to the lightest model that does it well. An easy answer reads figures out, a
 * medium one sums up what they say about one subject or sets two side by side, a hard one weighs them into a reason, a
 * choice or advice. The looking-up model has read the question and the results by the time it
 * stops, so it says which kind this is in the same reply, at no extra request. It is a light
 * model, so the wording of the question can move its rating up, never down. Anything unclear is
 * hard: rated too high a question costs one request, rated too low it costs a good answer.
 */
export type Difficulty = 'easy' | 'medium' | 'hard';

export const DONE_MARKS: Readonly<Record<Difficulty, string>> = {
  easy: 'DONE EASY',
  medium: 'DONE MEDIUM',
  hard: 'DONE HARD',
};

/** Asks for a reason, a choice or advice: hard whatever the model thinks. */
const NEEDS_WEIGHING =
  /\b(?:why|how come|should|better|worth|replac\w+|recommend\w*|suggest\w*|sign(?:ing)?|under-?rated|over-?rated|sustain\w*|set up|improve|find me|looking for|i need|we need)\b/i;

/** Asks what the figures say about someone, or two side by side, so reading them out is not enough. */
const NEEDS_SUMMING_UP =
  /\b(?:compare[ds]?|comparison|versus|vs|explain|scouting|strengths?|weak\w*)\b/i;

/** Asks for an opinion no single figure settles. */
const ASKS_OPINION = /\b(?:under-?rated|over-?rated|best value|hidden gems?|most improved)\b/i;
const DODGES =
  /\b(?:cannot|can't|can not|could not|unable to|not possible|impossible)\b|\b(?:no|not|n't)\b[^.]{0,40}\b(?:contain|include|metrics?|data|evidence|ratings?)\b/i;

/** The first sentence says it cannot be judged, where the reader asked for a judgement. */
export function dodges(question: string, draft: string): boolean {
  return ASKS_OPINION.test(question) && DODGES.test(draft.trim().split('\n')[0] ?? '');
}

/** Results from this many lookups take some putting together, so the question moves up a level. */
const MANY_RESULTS = 3;

export function difficultyOf(question: string, reply: string, results: number): Difficulty {
  const said = /^\W*done\W+(easy|medium)\b/i.exec(reply)?.[1]?.toLowerCase();
  if (!said || results === 0 || NEEDS_WEIGHING.test(question)) return 'hard';
  const many = results >= MANY_RESULTS;
  if (said === 'medium') return many ? 'hard' : 'medium';
  return many || NEEDS_SUMMING_UP.test(question) ? 'medium' : 'easy';
}
