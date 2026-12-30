/** What the card does to a running demo (demo-store.ts). It arrives with the card. */
import { getDemo, publish, type DemoState } from './demo-store';
import type { ChoiceKey, DuelSide } from './types';

export function goTo(index: number): void {
  const state = getDemo();
  if (!state || !state.script.stops[index] || index === state.index) return;
  publish({ ...state, index });
}

export function markDone(id: string): void {
  const state = getDemo();
  if (!state || state.done.includes(id)) return;
  publish({ ...state, done: [...state.done, id] });
}

/** The blind pick, once: the stops after it become the ones about that player. */
export function pickPlayer(key: NonNullable<DemoState['pick']>): void {
  const state = getDemo();
  if (!state || state.pick) return;
  const candidate = state.script.candidates?.find((c) => c.key === key);
  if (!candidate) return;
  const stops = [...state.script.stops.slice(0, state.index + 1), ...candidate.stops];
  publish({ ...state, pick: key, script: { ...state.script, stops } });
}

/** The visitor's xG, in whole per cent; the first answer stands. */
export function setGuess(guess: number): void {
  const state = getDemo();
  if (state && state.guess === undefined) publish({ ...state, guess });
}

/** The visitor's call on who played better; like the guess, the first answer stands. */
export function callBetter(better: DuelSide): void {
  const state = getDemo();
  if (state && !state.better) publish({ ...state, better });
}

/** The plan, chosen blind: the first choice stands. */
export function choosePlan(plan: ChoiceKey): void {
  const state = getDemo();
  if (state && !state.plan) publish({ ...state, plan });
}

/** The quickest striker, said before the figures show. */
export function pickQuickest(quick: number): void {
  const state = getDemo();
  if (state && state.quick === undefined) publish({ ...state, quick });
}

/** When Leicester went top for good, said before the race runs on. */
export function answerRace(race: number): void {
  const state = getDemo();
  if (state && state.race === undefined) publish({ ...state, race });
}

/** Another thousand seasons. The first guess at Leicester's titles stands. */
export function playAgain(titles: number): void {
  const state = getDemo();
  if (state) publish({ ...state, titles: state.titles ?? titles, draws: (state.draws ?? 0) + 1 });
}

/** The rest of what a running demo remembers. */
export function updateDemo(
  patch: Pick<
    Partial<DemoState>,
    'folded' | 'back' | 'viewing' | 'sifted' | 'mark' | 'vote' | 'club'
  >,
): void {
  const state = getDemo();
  if (state) publish({ ...state, ...patch });
}
