/**
 * A written draft on its way to the panel: what is wrong with it, what is left when lines are
 * dropped, and the answer's shape once it passes.
 *
 * Design position: the checks and blocks live in `grounding/`; what a chat turn adds is here. The
 * follow-up question is split off and dropped quietly if it fails, the length is bounded, and only
 * notes about a figure the reader can see are shown with it.
 */
import { placeholderIds } from '@scoutlens/shared';
import { withoutAdjective } from '../grounding/soften';
import { salvage, toBlocks, type AnswerBlock } from '../grounding/answer-blocks';
import { checkAnswer, parseAnswer, type Problem, type RawBlock } from '../grounding/cite-check';
import { nameForms, findForm, plainText } from '../grounding/common-words';
import type { FactRegistry } from '../grounding/facts';
import { render } from '../grounding/render';
import type { KnownName } from '../grounding/validator';
import { CHAT_LIMITS } from '../limits';
import type { PublicFact } from '../narration/narrate';
import type { ToolEntity } from './agent-state';
import { screenQuestion } from './brief';
import type { ToolResult } from './results';

export interface CheckContext {
  registry: FactRegistry;
  entities: readonly ToolEntity[];
  names: readonly KnownName[];
  /** The whole conversation, so a name or age said earlier may be repeated. */
  conversation: string;
  /** The last question, which the follow-up must not repeat. */
  asked: string;
}

export interface ChatFact extends PublicFact {
  /** The player or team a name stands for. */
  entity_id?: string;
}

export interface Answer {
  template: string;
  text: string;
  facts: ChatFact[];
  blocks: AnswerBlock[];
}

export interface Inspected {
  /** The draft without its follow-up line. */
  body: string;
  /** The follow-up question, when it holds up. */
  next: string | null;
  problems: Problem[];
}

const plain = (line: string): string =>
  line
    .replace(/\s*\[f\d+\]/g, '')
    .replace(/\*\*|__/g, '')
    .trim();

const shownLength = (blocks: readonly RawBlock[]): number =>
  blocks.map((b) => plain(b.text)).join('\n').length;

const sourceOf = (blocks: readonly RawBlock[]): string => blocks.map((b) => b.source).join('\n');

export const sameQuestion = (a: string, b: string): boolean => {
  const fold = (q: string) =>
    plainText(q)
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim();
  return fold(a) === fold(b);
};

const check = (text: string, ctx: CheckContext): Problem[] =>
  checkAnswer(text, ctx.registry, ctx.entities, ctx.names, ctx.conversation);

function followUp(
  bodyBlocks: readonly RawBlock[],
  next: RawBlock | undefined,
  ctx: CheckContext,
): string | null {
  if (!next || bodyBlocks.length === 0) return null;
  const text = plain(next.text);
  if (!text || screenQuestion(text) || sameQuestion(text, ctx.asked)) return null;
  const at = bodyBlocks.length;
  const failed = check(`${sourceOf(bodyBlocks)}\n${next.source}`, ctx).some((p) => p.block === at);
  return failed ? null : text;
}

/** The draft without the adjectives its figures do not bear out, where it can stand without them. */
function softened(draft: string, ctx: CheckContext): string {
  let blocks = parseAnswer(draft);
  // One word per line is found at a time.
  for (let pass = 0; pass < 4; pass += 1) {
    const words = new Map<number, string>();
    for (const p of check(sourceOf(blocks), ctx))
      if (p.code === 'judgement' && p.block !== null && p.excerpt) words.set(p.block, p.excerpt);
    const next = parseAnswer(
      sourceOf(
        blocks.map((b, i) => {
          const word = words.get(i);
          return word ? { ...b, source: withoutAdjective(b.source, word) } : b;
        }),
      ),
    );
    if (sourceOf(next) === sourceOf(blocks)) break;
    blocks = next;
  }
  return sourceOf(blocks);
}

export function inspect(draft: string, ctx: CheckContext): Inspected {
  const blocks = parseAnswer(softened(draft, ctx));
  const bodyBlocks = blocks.filter((b) => b.type !== 'next');
  const body = sourceOf(bodyBlocks);
  const problems = check(body, ctx);
  const max = CHAT_LIMITS.answerMaxChars.value;
  if (shownLength(bodyBlocks) > max)
    problems.push({
      block: null,
      code: 'format',
      message: `The answer is too long: keep it under ${max} characters.`,
    });
  return {
    body,
    next: followUp(
      bodyBlocks,
      blocks.find((b) => b.type === 'next'),
      ctx,
    ),
    problems,
  };
}

/** Drops failing lines, then the last lines that do not fit; null when nothing worth showing is left. */
export function keepWhatHolds(body: string, ctx: CheckContext): string | null {
  const kept = salvage(body, ctx.registry, ctx.entities, ctx.names, ctx.conversation);
  if (kept === null) return null;
  const blocks = parseAnswer(kept);
  let trimmed = false;
  while (blocks.length > 1 && shownLength(blocks) > CHAT_LIMITS.answerMaxChars.value) {
    blocks.pop();
    trimmed = true;
  }
  if (shownLength(blocks) > CHAT_LIMITS.answerMaxChars.value) return null;
  if (!blocks.some((b) => b.type === 'point' || b.type === 'para')) return null;
  // The verdict may have leaned on a figure in a line that was just trimmed.
  return trimmed && check(sourceOf(blocks), ctx).length > 0 ? null : sourceOf(blocks);
}

export function publicFacts(template: string, registry: FactRegistry): ChatFact[] {
  const out: ChatFact[] = [];
  for (const id of new Set(placeholderIds(template))) {
    const fact = registry.get(id);
    if (!fact) continue;
    const { toolHandle, cardRef, field } = fact.evidence;
    out.push({
      id,
      kind: fact.kind,
      display: fact.display,
      // Chat has no card on the page to scroll to; the field names the result and figure instead.
      card_ref: null,
      field: [toolHandle, cardRef, field].filter(Boolean).join(' / '),
      ...(fact.entityId ? { entity_id: fact.entityId } : {}),
    });
  }
  return out;
}

export function assemble(body: string, ctx: CheckContext): Answer {
  const blocks = toBlocks(body, ctx.registry, ctx.entities);
  // Bullets keep their marker, so a reader of `template` alone still sees the lines apart.
  const template = blocks
    .map((b) => (b.type === 'point' || b.type === 'caution' ? `• ${b.template}` : b.template))
    .join('\n');
  return {
    template,
    text: render(template, ctx.registry),
    facts: publicFacts(template, ctx.registry),
    blocks,
  };
}

/** A note that names a player or team matters only when the answer is about them. */
function concernsShown(caveat: string, result: ToolResult, shownIds: ReadonlySet<string>): boolean {
  const note = plainText(caveat);
  const named = result.entities.filter((e) =>
    nameForms(e.name, [], e.kind === 'player').some((f) => findForm(note, f).length > 0),
  );
  return named.length === 0 || named.some((e) => shownIds.has(String(e.id)));
}

/** At most two notes, and only from results whose figures are in the answer. */
export function relevantCaveats(
  results: readonly ToolResult[],
  facts: readonly ChatFact[],
  registry: FactRegistry,
): string[] {
  const handles = new Set(
    facts.filter((f) => !f.entity_id).map((f) => registry.get(f.id)?.evidence.toolHandle),
  );
  const shownIds = new Set(facts.flatMap((f) => f.entity_id ?? []));
  const out = results
    .filter((r) => handles.has(r.handle))
    .flatMap((r) => r.caveats.filter((c) => concernsShown(c, r, shownIds)));
  return [...new Set(out)].slice(0, CHAT_LIMITS.caveats.value);
}
