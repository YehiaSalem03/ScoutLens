/**
 * The offline recorder's model: follows a question's `script` instead of reasoning.
 *
 * Design position: it never types a figure or a name. Tool calls come from the script, and the
 * answer's `{eN}` / `{nN}` tokens are replaced by the names and cited figures the writer was
 * actually given, so a cassette it records passes the same check a live answer must. When a token
 * cannot be resolved (a tool returned an error on the fixture data) it answers with the plain
 * "nothing to report" sentence instead, which is also what a careful model would say.
 */
import type { EvalLlm, ModelRequest } from './cassette';
import { toResult } from './cassette';
import type { Question } from './types';

export const NOTHING_TO_REPORT =
  '**The tools returned nothing that answers that, so there is nothing to report.**';

/** Each name in the writer's evidence, and each figure written beside its citation. */
function evidence(req: ModelRequest): { names: string[]; figures: string[] } {
  // Only the data blocks: the brief has an example citation of its own.
  const text = req.messages
    .filter((m) => m.role === 'user')
    .flatMap((m) => [...(m.content ?? '').matchAll(/<data>\n([\s\S]*?)\n<\/data>/g)])
    .map((m) => m[1])
    .join('\n');
  const names = [...text.matchAll(/"names":(\[[^\]]*\])/g)].flatMap(
    (m) => JSON.parse(m[1] as string) as string[],
  );
  const figures = [...text.matchAll(/([+-]?\d[\d,]*(?:\.\d+)?%?) \[(f\d+)\]/g)].map(
    (m) => `${m[1]} [${m[2]}]`,
  );
  // The check reads a number standing alone inside a name ("Synth 1", a fixture nickname) as an
  // uncited figure, so the recorder does not write those.
  return { names: [...new Set(names)].filter((n) => !/(?:^|\s)\d/.test(n)), figures };
}

export function resolveAnswer(template: string, req: ModelRequest): string {
  const { names, figures } = evidence(req);
  let missing = false;
  const text = template.replace(/\{([en])(\d+)\}/g, (_m, kind: string, idx: string) => {
    const found = (kind === 'e' ? names : figures)[Number(idx)];
    if (!found) missing = true;
    return found ?? '';
  });
  return missing ? NOTHING_TO_REPORT : text;
}

export function policyLlm(question: Question): EvalLlm {
  return {
    availability: () => ({ available: true, reason: null, code: 'ok' }),
    async complete(req) {
      // A request that offers tools is a lookup; one without is the writer.
      if (req.tools) {
        const done = req.messages.filter((m) => m.role === 'tool').length;
        const next = question.script.tools[done];
        return toResult(
          next
            ? {
                content: null,
                toolCalls: [
                  { id: `call_${done}`, name: next.name, arguments: JSON.stringify(next.args) },
                ],
              }
            : { content: 'DONE', toolCalls: [] },
        );
      }
      const answer = question.script.answer;
      if (answer === undefined)
        throw new Error(`${question.id}: the script has no answer but the model was asked for one`);
      return toResult({ content: resolveAnswer(answer, req), toolCalls: [] });
    },
  };
}
