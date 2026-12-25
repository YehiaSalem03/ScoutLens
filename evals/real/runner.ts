/**
 * Asks the real-data questions, a few conversations at once, and keeps what it has.
 *
 * Design position: the free allowance is small, so every answer is appended as it arrives and a
 * later run asks only what is missing. A question the models could not be reached for is not an
 * answer and stays missing; a rejected answer is one, and counts against the run. Turns of one
 * conversation run in order, each with the earlier ones as history.
 */
import type { Answer } from './score';

export interface Question {
  id: string;
  persona: 'scouting' | 'opposition' | 'match' | 'season';
  context: { view: string; id?: number };
  focus?: Record<string, unknown>;
  /** Two team names: the page's match is their first meeting. */
  match?: [string, string];
  turns: string[];
}

export interface Message {
  role: 'user' | 'assistant';
  content: string;
}

export type Asked = Omit<Answer, 'id' | 'turn' | 'question'>;

/** History sent with a follow-up: the request takes six messages, the new question included. */
const HISTORY = 4;
/** These say nothing about the question, so it is asked again another time. */
const NOT_AN_ANSWER = new Set(['unavailable', 'provider']);

export interface RunOptions {
  questions: readonly Question[];
  /** Answers from earlier runs; the latest of each turn stands. */
  done: readonly Answer[];
  ask: (question: Question, messages: Message[]) => Promise<Asked>;
  keep: (answer: Answer) => void;
  parallel: number;
  /** Only these ids, asked again even if done. */
  only?: ReadonlySet<string> | undefined;
  /** At most this many questions in this run. */
  limit?: number | undefined;
  /** A reason to start nothing more, such as the day's allowance being spent. */
  stop?: () => string | null;
  print?: (line: string) => void;
}

export const turnKey = (id: string, turn: number): string => `${id}.${turn}`;

export function latest(answers: readonly Answer[]): Map<string, Answer> {
  return new Map(answers.map((a) => [turnKey(a.id, a.turn), a]));
}

export async function runQuestions(
  options: RunOptions,
): Promise<{ asked: number; stopped: string | null }> {
  const have = latest(options.done);
  const queue = options.questions.filter((q) => !options.only || options.only.has(q.id));
  let asked = 0;
  let stopped: string | null = null;

  const converse = async (q: Question): Promise<void> => {
    const messages: Message[] = [];
    for (const [turn, question] of q.turns.entries()) {
      messages.push({ role: 'user', content: question });
      let answer = options.only ? undefined : have.get(turnKey(q.id, turn));
      if (!answer) {
        stopped ??= options.stop?.() ?? null;
        if (stopped || asked >= (options.limit ?? Infinity)) return;
        asked += 1;
        const result = await options.ask(q, messages.slice(-(HISTORY + 1)));
        options.print?.(
          `${turnKey(q.id, turn)} ${result.cause ?? result.source} ${(result.ms / 1000).toFixed(1)} s`,
        );
        // Later turns lean on this one, so the conversation waits for it.
        if (result.cause && NOT_AN_ANSWER.has(result.cause)) return;
        answer = { id: q.id, turn, question, ...result };
        options.keep(answer);
      }
      messages.push({ role: 'assistant', content: answer.text.slice(0, 1_500) });
    }
  };

  const worker = async (): Promise<void> => {
    for (let q = queue.shift(); q; q = queue.shift()) await converse(q);
  };
  await Promise.all(Array.from({ length: Math.max(1, options.parallel) }, worker));
  return { asked, stopped };
}
