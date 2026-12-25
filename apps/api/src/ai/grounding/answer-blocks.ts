/**
 * A checked answer as the panel draws it, and what is left when part of it fails.
 *
 * Design position: the API keeps its `{fN}` template shape, so a figure keeps its hover evidence.
 * A placeholder shows exactly what the model wrote, rounding included. Salvage only removes whole
 * lines: editing inside a sentence would publish words nobody wrote.
 */
import type { ToolEntity } from '../agent/agent-state';
import { bindNumbers, checkAnswer, parseAnswer, type BlockType } from './cite-check';
import { findForm, nameForms, plainText } from './common-words';
import type { FactRegistry } from './facts';
import type { KnownName } from './validator';

export interface AnswerBlock {
  type: BlockType;
  template: string;
}

interface Span {
  start: number;
  end: number;
  text: string;
}

/** Full names first, then surnames that only one player in the results has. */
function entitySpans(
  line: string,
  entities: readonly ToolEntity[],
  registry: FactRegistry,
): Span[] {
  const forms = entities.flatMap((entity) =>
    nameForms(entity.name, [], entity.kind === 'player').map((form) => ({ entity, form })),
  );
  const owners = new Map<string, Set<number>>();
  for (const { entity, form } of forms)
    owners.set(form.text, (owners.get(form.text) ?? new Set()).add(entity.id));
  const plain = plainText(line);
  return forms
    .filter(
      ({ entity, form }) => entity.kind !== 'competition' && owners.get(form.text)?.size === 1,
    )
    .sort((a, b) => b.form.text.length - a.form.text.length)
    .flatMap(({ entity, form }) =>
      findForm(plain, form).map((start) => {
        const end = start + form.text.length;
        const kind = entity.kind === 'team' ? 'team' : 'player';
        const { id } = registry.register({
          kind,
          value: entity.name,
          display: line.slice(start, end),
          entityId: String(entity.id),
          evidence: { toolHandle: 'data', field: `${kind} name` },
        });
        return { start, end, text: `{${id}}` };
      }),
    );
}

function template(line: string, registry: FactRegistry, entities: readonly ToolEntity[]): string {
  const { numbers, citations } = bindNumbers(line, registry);
  const figures: Span[] = numbers.flatMap((n) => {
    const fact = n.factId === null ? undefined : registry.get(n.factId);
    if (!fact) return [];
    const shown = registry.register({ ...fact, display: n.written });
    return [{ start: n.start, end: n.end, text: `{${shown.id}}` }];
  });
  const removed: Span[] = citations.map((c) => ({
    start: line.slice(0, c.start).trimEnd().length,
    end: c.end,
    text: '',
  }));

  let out = '';
  let at = 0;
  for (const span of [...figures, ...removed, ...entitySpans(line, entities, registry)].sort(
    (a, b) => a.start - b.start || b.end - a.end,
  )) {
    if (span.start < at) continue;
    out += line.slice(at, span.start) + span.text;
    at = span.end;
  }
  return (out + line.slice(at))
    .replace(/\(\s*\)/g, '')
    .replace(/\s+([,.;:)])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function toBlocks(
  text: string,
  registry: FactRegistry,
  entities: readonly ToolEntity[],
): AnswerBlock[] {
  return parseAnswer(text).map((b) => ({
    type: b.type,
    template: template(b.text, registry, entities),
  }));
}

/**
 * The answer without the lines that fail, still with its citations; null when there is nothing
 * worth showing, because the verdict failed or no point is left to support it.
 */
export function salvage(
  text: string,
  registry: FactRegistry,
  entities: readonly ToolEntity[],
  names: readonly KnownName[],
  question: string,
): string | null {
  let blocks = parseAnswer(text);
  for (;;) {
    const kept = blocks.map((b) => b.source).join('\n');
    const problems = checkAnswer(kept, registry, entities, names, question);
    if (problems.length === 0)
      return blocks.some((b) => b.type === 'point' || b.type === 'para') ? kept : null;
    if (problems.some((p) => p.block === null || blocks[p.block]?.type === 'verdict')) return null;
    // Checked again after removing: the verdict may have leaned on a figure that just went.
    const failed = new Set(problems.map((p) => p.block));
    blocks = blocks.filter((_, i) => !failed.has(i));
  }
}
