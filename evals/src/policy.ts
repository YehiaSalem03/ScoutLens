/**
 * The offline recorder's model: follows a question's `script` instead of reasoning.
 *
 * Design position: it never types a figure or a name. Tool calls come from the script, and the
 * answer's `{eN}` / `{nN}` tokens are replaced by the placeholder ids the tool results actually
 * contain, so a cassette it records passes the same validator a live answer must. When a token
 * cannot be resolved (a tool returned an error on the fixture data) it answers with the plain
 * "nothing to report" sentence instead, which is also what a careful model would say.
 */
import type { EvalLlm, ModelRequest } from './cassette';
import { toResult } from './cassette';
import type { Question } from './types';

export const NOTHING_TO_REPORT =
  'The tools returned nothing that answers that, so there is nothing to report.';

interface View {
  entities?: Array<{ fact: string }>;
  facts?: Array<{ id: string; kind: string }>;
}

function views(req: ModelRequest): View[] {
  const out: View[] = [];
  for (const m of req.messages) {
    if (m.role !== 'tool' || !m.content) continue;
    const body = /^<data>\n([\s\S]*)\n<\/data>$/.exec(m.content)?.[1];
    if (!body) continue;
    try {
      out.push(JSON.parse(body) as View);
    } catch {
      // an error result is still valid JSON; anything else is ignored
    }
  }
  return out;
}

export function resolveAnswer(template: string, req: ModelRequest): string {
  const all = views(req);
  const entities = all.flatMap((v) => (v.entities ?? []).map((e) => e.fact));
  const numbers = all.flatMap((v) =>
    (v.facts ?? []).filter((f) => f.kind === 'number').map((f) => f.id),
  );
  let missing = false;
  const text = template.replace(/\{([en])(\d+)\}/g, (_m, kind: string, idx: string) => {
    const id = (kind === 'e' ? entities : numbers)[Number(idx)];
    if (!id) missing = true;
    return id ? `{${id}}` : '';
  });
  return missing ? NOTHING_TO_REPORT : text;
}

export function policyLlm(question: Question): EvalLlm {
  return {
    availability: () => ({ available: true, reason: null, code: 'ok' }),
    async complete(req) {
      const done = req.messages.filter((m) => m.role === 'tool').length;
      const next = question.script.tools[done];
      if (next && req.tools) {
        return toResult({
          content: null,
          toolCalls: [
            { id: `call_${done}`, name: next.name, arguments: JSON.stringify(next.args) },
          ],
        });
      }
      const answer = question.script.answer;
      if (answer === undefined)
        throw new Error(`${question.id}: the script has no answer but the model was asked for one`);
      return toResult({ content: resolveAnswer(answer, req), toolCalls: [] });
    },
  };
}
