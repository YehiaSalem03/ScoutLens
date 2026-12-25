/**
 * The chat agent's round runner.
 *
 * Design position (PLAN section 4 loop row, section 10): a bounded loop of model rounds in which
 * the model may call read-only tools, then must answer in prose built from placeholders. The
 * answer goes through the same gates as every other AI text: validator (rules 1 to 8), one repair,
 * render, Corpus check against the tool payloads the model was shown; a rejection becomes a
 * deterministic summary of the tool results, never the model's text. Like narration this function
 * never throws for provider trouble or a bad answer: degradation is the normal path.
 *
 * Why the loop is shaped this way:
 * - Groq cannot combine tool use with strict JSON output (ADR 0011), so tool rounds are free text
 *   and the final answer is plain prose, parsed leniently if the model wraps it in JSON anyway.
 * - `maxRounds` bounds spend: each round is a billed, rate-limited call. When exhausted, the agent
 *   is asked once more WITHOUT tools to answer from what it has.
 * - History is capped at 6 messages and every user message is stripped and length-capped: the
 *   client resends the conversation, so it is untrusted input.
 */
import { TUNABLES, placeholderIds, type Card } from '@scoutlens/shared';
import { Corpus } from '../grounding/corpus';
import { UnknownFactError, renderGrounded } from '../grounding/render';
import {
  findKnownName,
  validate,
  type KnownName,
  type ValidationResult,
} from '../grounding/validator';
import { extractJson } from '../llm/json-extract';
import type { LlmClient } from '../llm/llm-client';
import { LlmError, LlmUnavailableError, type LlmMessage, type LlmResult } from '../llm/types';
import type { PublicFact } from '../narration/narrate';
import { sanitiseUserText } from '../narration/prompt';
import { AgentState, type ToolTrace } from './agent-state';
import {
  GENERAL_MARKER,
  buildBrief,
  chatRepairMessage,
  contextLine,
  screenQuestion,
} from './brief';
import type { ChatFocus } from './chat.schemas';
import { runTool, toolSpecs, toolsForView } from './tools';
import type { AgentDeps, ToolDef } from './tools';

export type ChatLlm = Pick<LlmClient, 'availability' | 'complete'>;

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface PageContext {
  view: string;
  id?: number | undefined;
  comp?: string | undefined;
}

export type ChatFallbackCause =
  'unavailable' | 'provider' | 'output' | 'validation' | 'grounding' | 'refused';

export interface ChatResult {
  source: 'ai' | 'deterministic';
  /** Display text, placeholders substituted. */
  text: string;
  /** Text with `{fN}` intact (AI only); equals `text` for deterministic output. */
  template: string;
  facts: PublicFact[];
  basis: string;
  caveats: string[];
  available: boolean;
  reason: string | null;
  fallbackCause: ChatFallbackCause | null;
  toolsUsed: ToolTrace[];
  /** Cards the agent emitted, built by the server from tool results. */
  cards: Card[];
  /** Model calls made. */
  rounds: number;
  /** data: from tool results; glossary: a term defined from the glossary; general: model knowledge. */
  kind: 'data' | 'glossary' | 'general';
}

export interface ChatLoopInput {
  llm: ChatLlm;
  deps: AgentDeps;
  names: readonly KnownName[];
  messages: readonly ChatMessage[];
  context?: PageContext | undefined;
  /** The card the user is asking about; the client resends it every turn. */
  focus?: ChatFocus | undefined;
  tools?: readonly ToolDef[];
  logger?: { warn(message: string): void; log?(message: string): void };
  /**
   * Investigate reuses this loop (same gates, same fallback discipline) with its own brief,
   * round budget and deterministic summary; chat leaves all of these unset.
   */
  mode?: LoopMode;
}

export interface LoopMode {
  /** Appended to the brief's system text. */
  systemSuffix?: string;
  /** Tool rounds before the model must answer. */
  maxRounds?: number;
  /** Ledger kinds for the tool rounds and the final answer. */
  kinds?: { tools: 'chat_tools' | 'investigation'; answer: 'chat' | 'investigation' };
  /** True once the caller is gone (browser closed the stream): stop spending model calls. */
  aborted?: () => boolean;
  /** Called after each tool call, so a caller can stream the steps as they happen. */
  onStep?: (step: ToolTrace) => void;
  /** Deterministic text when the model cannot be used; default is the first tool summaries. */
  summarise?: (state: AgentState) => string;
}

export const AI_BASIS =
  'Written by AI from tool results fetched for this question. Every number and name is substituted from those results, not typed by the model.';
const COMPUTED_BASIS = 'Computed from the tool results; no model wrote this.';
export const GENERAL_BASIS = 'General football knowledge, not from the data.';
const GLOSSARY_BASIS =
  'Written by AI around a ScoutLens glossary definition; the definition itself is substituted from the glossary, not typed by the model.';
/** History messages from the assistant are our own earlier answers; cap what a forged one can carry. */
const ASSISTANT_HISTORY_MAX_CHARS = 1_500;

/** Last N messages, cleaned. The client resends history, so nothing in it is trusted. */
export function prepareHistory(messages: readonly ChatMessage[]): ChatMessage[] {
  const cleaned = messages
    .filter((m) => m.role === 'user' || m.role === 'assistant')
    .map((m): ChatMessage => ({
      role: m.role,
      content:
        m.role === 'user'
          ? sanitiseUserText(m.content)
          : // eslint-disable-next-line no-control-regex
            m.content.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, ASSISTANT_HISTORY_MAX_CHARS),
    }))
    .filter((m) => m.content.length > 0)
    .slice(-TUNABLES.ai.agentMaxTurns.value);
  // The window may start mid-conversation; a reply with no question before it is noise.
  while (cleaned.length > 0 && cleaned[0]?.role === 'assistant') cleaned.shift();
  return cleaned;
}

/** The answer text from a model reply: prose, or `{"text": ...}` if the model wrapped it in JSON anyway. */
export function extractAnswer(content: string | null): string {
  const raw = (content ?? '').trim();
  if (raw.startsWith('{') || raw.startsWith('```')) {
    const parsed = extractJson(raw);
    if (parsed.ok && parsed.value && typeof parsed.value === 'object') {
      const text = (parsed.value as Record<string, unknown>)['text'];
      if (typeof text === 'string') return text.trim();
    }
  }
  return raw;
}

function publicFacts(template: string, state: AgentState): PublicFact[] {
  const seen = new Set<string>();
  const out: PublicFact[] = [];
  for (const id of placeholderIds(template)) {
    if (seen.has(id)) continue;
    seen.add(id);
    const fact = state.registry.get(id);
    if (!fact) continue;
    const { toolHandle, cardRef, field } = fact.evidence;
    out.push({
      id,
      kind: fact.kind,
      display: fact.display,
      // Chat has no card on the page to scroll to; the field names the result and card instead.
      card_ref: null,
      field: [toolHandle, cardRef, field].filter(Boolean).join(' / '),
    });
  }
  return out;
}

/** Deterministic text: the tool results summarised (PLAN section 10: "chat = the tool results summarised by a template"). */
function summariseResults(state: AgentState): string {
  // Two lookups that both came back empty must not print the same sentence twice.
  const parts = [...new Set([...state.results.values()].map((r) => r.outcome.summary))].slice(0, 3);
  return parts.join(' ');
}

/** True when every tool result of the turn is a glossary definition: the answer is a definition, not data. */
function glossaryOnly(state: AgentState): boolean {
  const results = [...state.results.values()];
  return results.length > 0 && results.every((r) => r.tool === 'define_term');
}

/**
 * Why a "GENERAL:" answer must not stand, or null when it may. General knowledge never follows a
 * tool call (the answer would mix data with memory) and never answers a question that names a
 * player or team from the data: that is a data question and needs the tools.
 */
function generalNotAllowed(
  state: AgentState,
  question: string,
  names: readonly KnownName[],
): string | null {
  if (state.queried)
    return 'You fetched tool results, so answer from them with placeholders; GENERAL: is only for answers with no tool data.';
  if (
    findKnownName(
      question,
      names.filter((n) => n.kind !== 'competition'),
    )
  )
    return 'The question names a player or team in the data, so it is a data question. Call the tools and answer with placeholders instead of GENERAL:.';
  return null;
}

export async function runChat(input: ChatLoopInput): Promise<ChatResult> {
  const { llm } = input;
  const state = new AgentState();
  const history = prepareHistory(input.messages);
  const question = history.filter((m) => m.role === 'user').at(-1)?.content ?? '';

  const finish = (
    fields: Partial<ChatResult> &
      Pick<ChatResult, 'text' | 'source' | 'available' | 'reason' | 'fallbackCause'>,
    rounds: number,
  ): ChatResult => ({
    template: fields.text,
    facts: [],
    basis: COMPUTED_BASIS,
    caveats: [],
    toolsUsed: state.trace,
    cards: state.emitted,
    rounds,
    kind: 'data',
    ...fields,
  });

  const caveatsFromResults = (): string[] =>
    [...new Set([...state.results.values()].flatMap((r) => r.outcome.caveats))].slice(0, 6);

  const fallback = (
    cause: ChatFallbackCause,
    reason: string,
    available: boolean,
    rounds: number,
  ): ChatResult => {
    const summary = input.mode?.summarise ? input.mode.summarise(state) : summariseResults(state);
    return finish(
      {
        text:
          summary ||
          'I could not produce a grounded answer to that. Try a more specific question about a player or a team.',
        source: 'deterministic',
        available,
        reason,
        fallbackCause: cause,
        caveats: caveatsFromResults(),
      },
      rounds,
    );
  };

  const screen = question ? screenQuestion(question) : null;
  if (screen) {
    return finish(
      {
        text: screen.reply,
        source: 'deterministic',
        available: llm.availability().available,
        reason: null,
        fallbackCause: 'refused',
      },
      0,
    );
  }
  if (!question) {
    return finish(
      {
        text: 'Ask a question about a player or a team.',
        source: 'deterministic',
        available: llm.availability().available,
        reason: null,
        fallbackCause: 'refused',
      },
      0,
    );
  }

  const availability = llm.availability();
  if (!availability.available) {
    return finish(
      {
        text: 'The AI analyst is not available right now, so there is no answer to show. The search, compare and team screens still work.',
        source: 'deterministic',
        available: false,
        reason: availability.reason ?? 'AI is not available.',
        fallbackCause: 'unavailable',
      },
      0,
    );
  }

  const brief = buildBrief();
  const messages: LlmMessage[] = [
    {
      role: 'system',
      content:
        brief.system + (input.mode?.systemSuffix ?? '') + contextLine(input.context, input.focus),
    },
    ...history.map((m): LlmMessage => ({ role: m.role, content: m.content })),
  ];
  const offered = input.tools ?? toolsForView(input.context?.view);
  const tools = toolSpecs(offered);
  const maxRounds = input.mode?.maxRounds ?? TUNABLES.ai.agentMaxRounds.value;
  const kinds = input.mode?.kinds ?? { tools: 'chat_tools', answer: 'chat' };
  const maxPerRound = TUNABLES.ai.agentMaxToolCallsPerRound.value;
  const maxOutputTokens = TUNABLES.ai.agentMaxOutputTokens.value;
  let toolRounds = 0;
  let modelCalls = 0;
  let noTools = false;
  let repaired = false;

  for (;;) {
    if (input.mode?.aborted?.())
      return fallback('provider', 'The request was cancelled.', true, modelCalls);
    noTools = noTools || toolRounds >= maxRounds;
    let result: LlmResult;
    try {
      modelCalls += 1;
      result = await llm.complete({
        kind: noTools ? kinds.answer : kinds.tools,
        role: 'lookup',
        messages,
        ...(noTools ? {} : { tools }),
        maxOutputTokens,
      });
    } catch (e) {
      if (e instanceof LlmUnavailableError)
        return fallback('unavailable', e.reason, false, modelCalls - 1);
      if (e instanceof LlmError) return fallback('provider', e.reason, false, modelCalls);
      throw e;
    }

    if (!noTools && result.toolCalls.length > 0) {
      messages.push({ role: 'assistant', content: result.content, toolCalls: result.toolCalls });
      for (const [i, call] of result.toolCalls.entries()) {
        const traced = state.trace.length;
        // What the model asked for, so a wrong answer can be traced to its tool arguments.
        input.logger?.log?.(`agent tool ${call.name} ${call.arguments.slice(0, 300)}`);
        const run =
          i < maxPerRound
            ? await runTool(
                call.name,
                call.arguments,
                state,
                input.deps,
                (tool, error) =>
                  input.logger?.warn(`agent tool "${tool}" failed unexpectedly: ${String(error)}`),
                offered,
              )
            : {
                ok: false,
                content: `<data>\n${JSON.stringify({ error: `Too many tool calls in one round; at most ${maxPerRound} are run.` })}\n</data>`,
              };
        messages.push({ role: 'tool', toolCallId: call.id, content: run.content });
        const step = state.trace.at(-1);
        if (step && state.trace.length > traced) input.mode?.onStep?.(step);
      }
      toolRounds += 1;
      continue;
    }

    const text = extractAnswer(result.content);
    if (!text)
      return fallback(
        'output',
        'The AI returned no answer, so the computed summary is shown.',
        true,
        modelCalls,
      );

    // "GENERAL: ..." marks general football knowledge: a different validator profile, no facts.
    const generalAnswer = GENERAL_MARKER.test(text);
    const body = generalAnswer ? text.replace(GENERAL_MARKER, '').trim() : text;
    const limits = {
      maxChars: TUNABLES.ai.agentAnswerMaxChars.value,
      maxSentences: TUNABLES.ai.agentAnswerMaxSentences.value,
    };
    const dataQuestion = generalAnswer ? generalNotAllowed(state, question, input.names) : null;
    const verdict: ValidationResult = dataQuestion
      ? { ok: false, violations: [{ rule: 3, message: dataQuestion }] }
      : validate(body, {
          registry: state.registry,
          names: input.names,
          ...limits,
          ...(generalAnswer ? { profile: 'general' as const } : {}),
        });
    if (!verdict.ok) {
      if (!repaired) {
        repaired = true;
        // The repair must answer, not fetch more; except when it was told to fetch.
        noTools = dataQuestion === null;
        messages.push({ role: 'assistant', content: text.slice(0, 2_000) });
        messages.push({ role: 'user', content: chatRepairMessage(verdict.violations) });
        continue;
      }
      input.logger?.warn(
        `chat answer rejected by the validator (rules ${verdict.violations.map((v) => v.rule).join(',')}); served the computed summary`,
      );
      return fallback(
        'validation',
        'The AI text broke the grounding rules, so the computed summary is shown.',
        true,
        modelCalls,
      );
    }

    if (generalAnswer) {
      return finish(
        {
          text: body,
          template: body,
          source: 'ai',
          basis: GENERAL_BASIS,
          available: true,
          reason: null,
          fallbackCause: null,
          kind: 'general',
        },
        modelCalls,
      );
    }

    try {
      const rendered = renderGrounded(text, state.registry, Corpus.of(...state.evidence()));
      if (!rendered.ok) {
        input.logger?.warn('chat answer rejected by the Corpus gate; served the computed summary');
        return fallback(
          'grounding',
          'The AI text cited a figure the tool results do not support, so the computed summary is shown.',
          true,
          modelCalls,
        );
      }
      return finish(
        {
          text: rendered.text,
          template: text,
          source: 'ai',
          facts: publicFacts(text, state),
          basis: glossaryOnly(state) ? GLOSSARY_BASIS : AI_BASIS,
          kind: glossaryOnly(state) ? 'glossary' : 'data',
          caveats: caveatsFromResults(),
          available: true,
          reason: null,
          fallbackCause: null,
        },
        modelCalls,
      );
    } catch (e) {
      if (e instanceof UnknownFactError)
        return fallback(
          'validation',
          'The AI text broke the grounding rules, so the computed summary is shown.',
          true,
          modelCalls,
        );
      throw e;
    }
  }
}
