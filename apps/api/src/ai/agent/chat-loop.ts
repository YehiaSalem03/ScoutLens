/**
 * The chat engine: a light model looks things up, a second call writes, the server checks. How hard
 * the question is (`difficulty.ts`) decides which model writes.
 *
 * Design position: the two jobs are separate calls. Looking up is a bounded loop of tool rounds on
 * the light models; writing starts from a clean message holding the conversation and the evidence,
 * so the writer never reads tool-call history and needs no tool schemas. The writer may ask once
 * for more lookups. What it writes is checked figure by figure against the citations; a failure is
 * retried once, then the bad lines are dropped, then the tool rows are summarised in code. A
 * reader never sees a model's words that did not pass. Like narration this function never throws
 * for provider trouble or a bad answer: degradation is the normal path.
 *
 * Other choices:
 * - A turn cut off by the output limit is asked again, never shown.
 * - One strong model is asked, so nobody waits on two. When it cannot write in time a backup model
 *   does, through the same checks: Qwen with thinking on, then the light one.
 * - History is capped and every user message is stripped and length-capped: the client resends the
 *   conversation, so it is untrusted input.
 * - The table under an answer and the follow-up buttons are built by rule, at no model cost.
 */
import { TUNABLES, type Card } from '@scoutlens/shared';
import type { AnswerBlock } from '../grounding/answer-blocks';
import { findKnownName, validate, type KnownName } from '../grounding/validator';
import { CHAT_LIMITS, MEDIUM_MODEL, STRONG_MODELS } from '../limits';
import { extractJson } from '../llm/json-extract';
import type { CompleteRequest, LlmClient } from '../llm/llm-client';
import {
  LlmError,
  LlmUnavailableError,
  type LlmKind,
  type LlmMessage,
  type LlmResult,
  type LlmRole,
} from '../llm/types';
import { sanitiseUserText } from '../narration/prompt';
import { AgentState, type ToolEntity, type ToolTrace } from './agent-state';
import { answerCards } from './answer-cards';
import {
  assemble,
  inspect,
  keepWhatHolds,
  relevantCaveats,
  type ChatFact,
  type CheckContext,
} from './answer';
import {
  GENERAL_MARKER,
  NEED_MARKER,
  chatRepairMessage,
  contextLine,
  lookupBrief,
  retryMessage,
  screenQuestion,
  writerBrief,
} from './brief';
import type { ChatFocus } from './chat.schemas';
import { difficultyOf, dodges, strongModelsFor, type Difficulty } from './difficulty';
import { buildFollowUps } from './follow-ups';
import { describePage, type PageContext } from './page';
import { personaLookup, personaSuffix, type Persona } from './personas';
import { jobsNote, listedFigures, withRatingNotes } from './rating-notes';
import type { ToolResult } from './results';
import { computedSummary } from './summary';
import { evidenceText } from './tools/register';
import { runTool, toolSpecs, toolsForView } from './tools';
import type { AgentDeps, ToolDef } from './tools';

export type { PageContext };

export type ChatLlm = Pick<LlmClient, 'availability' | 'complete'>;

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export type ChatFallbackCause =
  'unavailable' | 'provider' | 'output' | 'validation' | 'grounding' | 'refused';

export interface ChatResult {
  source: 'ai' | 'deterministic';
  /** Display text, placeholders substituted. */
  text: string;
  /** Text with `{fN}` intact (AI only); equals `text` for deterministic output. */
  template: string;
  facts: ChatFact[];
  /** The answer line by line (data answers by a model only). */
  blocks: AnswerBlock[];
  basis: string;
  caveats: string[];
  available: boolean;
  reason: string | null;
  fallbackCause: ChatFallbackCause | null;
  toolsUsed: ToolTrace[];
  /** Tables and cards built by the server from the tool results. */
  cards: Card[];
  followUps: string[];
  /** Model calls made. */
  rounds: number;
  /** The model that wrote the words shown; null when code wrote them. */
  model: string | null;
  /** How hard the question proved to be, which decided the model asked to write. */
  difficulty: Difficulty;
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
  persona?: Persona | undefined;
  tools?: readonly ToolDef[];
  logger?: { warn(message: string): void; log?(message: string): void };
  /**
   * Investigate reuses this engine (same checks, same fallbacks) with its own instructions,
   * round budget and computed summary; chat leaves all of these unset.
   */
  mode?: LoopMode;
}

export interface LoopMode {
  /** Added to the looking-up brief. */
  lookupSuffix?: string;
  /** Added to the writer's brief. */
  writeSuffix?: string;
  /** Tool rounds before the writer takes over. */
  maxRounds?: number;
  /** Ledger kinds for the lookup calls and the writing calls. */
  kinds?: { tools: LlmKind; answer: LlmKind };
  /** True once the caller is gone (browser closed the stream): stop spending model calls. */
  aborted?: () => boolean;
  /** Called after each tool call, so a caller can stream the steps as they happen. */
  onStep?: (step: ToolTrace) => void;
  /** Called when the looking up is over and the answer is being written. */
  onWriting?: () => void;
  /** Text when no model's words can be shown; default is built from the tool rows. */
  summarise?: (results: readonly ToolResult[]) => string;
  /** True when nobody is waiting: a strong model always writes, for as long as it needs. */
  patient?: boolean;
  /** False for answers that carry no follow-up buttons. */
  followUps?: boolean;
}

export const AI_BASIS =
  'Written by AI from tool results fetched for this question. Every figure is checked against the result it cites.';
const COMPUTED_BASIS = 'Computed from the tool results; no model wrote this.';
export const GENERAL_BASIS = 'General football knowledge, not from the data.';
const GLOSSARY_BASIS =
  'A ScoutLens glossary definition, shown as written; the AI only chose which term to look up.';
const NO_ANSWER =
  'I could not produce a grounded answer to that. Try a more specific question about a player or a team.';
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

/** Why the model cannot answer in the reply at hand; carries what the fallback should say. */
class Stop extends Error {
  constructor(
    readonly why: ChatFallbackCause,
    readonly reason: string,
    readonly available = true,
  ) {
    super(reason);
  }
}

const cancelled = () => new Stop('provider', 'The request was cancelled.');

/** What a model wrote, and which model. */
interface Draft {
  text: string;
  model: string | null;
}

const draftOf = (result: LlmResult): Draft => ({
  text: extractAnswer(result.content),
  model: result.requestedModel ?? null,
});

/** Asks about this league or season, so a general explanation is half an answer at most. */
const ASKS_ABOUT_LEAGUE = /\b(?:this (?:league|season)|in the league)\b/i;

/** One turn's working state: the calls it has made and what they brought back. */
class Turn {
  readonly state = new AgentState();
  calls = 0;
  /**
   * From the wording at first, then again after the looking up. An easy question moves up when the
   * light model's draft falls short.
   */
  difficulty: Difficulty;
  /** Time spent waiting for the strong models, over this turn's drafts. */
  private writingMs = 0;

  constructor(
    readonly input: ChatLoopInput,
    readonly history: ChatMessage[],
    readonly question: string,
  ) {
    this.difficulty = difficultyOf(question, '', 0);
  }

  private kind(of: 'tools' | 'answer'): LlmKind {
    const kinds = this.input.mode?.kinds ?? { tools: 'chat_tools', answer: 'chat' };
    return kinds[of];
  }

  /** One model call, asked again once if the output limit cut it off. */
  async call(
    role: LlmRole,
    of: 'tools' | 'answer',
    messages: LlmMessage[],
    options: Pick<
      CompleteRequest,
      'tools' | 'budgetMs' | 'modelMs' | 'oneTry' | 'maxOutputTokens' | 'prefer' | 'only' | 'skip'
    > = {},
  ): Promise<LlmResult> {
    let asked = messages;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      if (this.input.mode?.aborted?.()) throw cancelled();
      let result: LlmResult;
      try {
        this.calls += 1;
        result = await this.input.llm.complete({
          kind: this.kind(of),
          role,
          messages: asked,
          ...(role === 'lookup' ? { attemptMs: CHAT_LIMITS.lookupAttemptMs.value } : {}),
          maxOutputTokens:
            of === 'answer'
              ? CHAT_LIMITS.writeMaxOutputTokens.value
              : CHAT_LIMITS.lookupMaxOutputTokens.value,
          ...options,
        });
      } catch (e) {
        // Nothing was sent to a provider, so no call was made.
        if (e instanceof LlmUnavailableError) this.calls -= 1;
        throw e;
      }
      if (result.finishReason !== 'length') return result;
      this.input.logger?.warn('a model reply was cut off by the output limit');
      if (of === 'answer')
        asked = [
          ...messages,
          { role: 'user', content: 'That reply was cut off. Write a shorter one.' },
        ];
    }
    throw new Stop('output', 'The AI answer was cut off, so the computed summary is shown.');
  }

  /** How long a strong model may take over the next draft; null when too little time is left. */
  private writeBudget(): number | null {
    const left = CHAT_LIMITS.writeTotalMs.value - this.writingMs;
    return left < CHAT_LIMITS.writeMinMs.value
      ? null
      : Math.min(CHAT_LIMITS.writeModelMs.value, left);
  }

  /** The light model was not up to it, so a stronger one writes from here on. */
  moveUp(): void {
    if (this.difficulty === 'easy') this.difficulty = 'medium';
  }

  /** The light model's draft of an easy answer, or null when it cannot write one. */
  private async writeEasy(messages: LlmMessage[]): Promise<Draft | null> {
    try {
      const draft = draftOf(await this.call('lookup', 'answer', messages));
      if (draft.text) return draft;
    } catch (e) {
      if (!(e instanceof LlmError)) throw e;
    }
    this.moveUp();
    return null;
  }

  /** The strong models kept for this kind of question, or null when none can write in time. */
  private async writeStrong(messages: LlmMessage[], prefer: string | null) {
    const only = strongModelsFor(this.difficulty);
    const budgetMs = this.writeBudget();
    // A retry goes back to the model that wrote the draft, which may be a backup one.
    if (budgetMs === null || (prefer && !only.includes(prefer))) return null;
    try {
      return await this.call('write', 'answer', messages, {
        budgetMs,
        oneTry: true,
        only,
        ...(prefer ? { prefer } : {}),
      });
    } catch (e) {
      if (!(e instanceof LlmError)) throw e;
      this.input.logger?.warn(`no strong model could write: ${e.reason}`);
      return null;
    }
  }

  /** The rest of the write list, then the light model by the way that always waits for it. */
  private async writeBackup(messages: LlmMessage[], prefer: string | null): Promise<LlmResult> {
    try {
      return await this.call('write', 'answer', messages, {
        budgetMs: CHAT_LIMITS.backupBudgetMs.value,
        modelMs: CHAT_LIMITS.backupModelMs.value,
        maxOutputTokens: CHAT_LIMITS.backupMaxOutputTokens.value,
        skip: STRONG_MODELS.value,
        ...(prefer ? { prefer } : {}),
      });
    } catch (e) {
      if (!(e instanceof LlmError)) throw e;
      this.input.logger?.warn(`no backup model could write: ${e.reason}`);
      return this.call('lookup', 'answer', messages);
    }
  }

  /** With nobody waiting, the whole write list in turn, for as long as it needs. */
  private async writePatiently(messages: LlmMessage[], prefer: string | null): Promise<LlmResult> {
    const first = prefer ?? (this.difficulty === 'medium' ? MEDIUM_MODEL.value : null);
    try {
      return await this.call('write', 'answer', messages, first ? { prefer: first } : {});
    } catch (e) {
      if (!(e instanceof LlmError)) throw e;
      this.input.logger?.warn(`no model could write: ${e.reason}`);
      return this.call('lookup', 'answer', messages);
    }
  }

  /**
   * An easy question goes to the light model. Otherwise the strong models of its kind write, and
   * when none can in time a backup model does, through the same checks.
   */
  async write(messages: LlmMessage[], prefer: string | null = null): Promise<Draft> {
    const easy = this.difficulty === 'easy' ? await this.writeEasy(messages) : null;
    if (easy) return easy;
    let result: LlmResult;
    const started = Date.now();
    try {
      result = this.input.mode?.patient
        ? await this.writePatiently(messages, prefer)
        : ((await this.writeStrong(messages, prefer)) ??
          (await this.writeBackup(messages, prefer)));
    } finally {
      this.writingMs += Date.now() - started;
    }
    const draft = draftOf(result);
    if (!draft.text)
      throw new Stop('output', 'The AI returned no answer, so the computed summary is shown.');
    return draft;
  }

  /** Runs one reply's tool calls and returns the messages that answer them. */
  async runCalls(result: LlmResult, offered: readonly ToolDef[]): Promise<LlmMessage[]> {
    const out: LlmMessage[] = [
      { role: 'assistant', content: result.content, toolCalls: result.toolCalls },
    ];
    const max = CHAT_LIMITS.toolCallsPerRound.value;
    for (const [i, call] of result.toolCalls.entries()) {
      const traced = this.state.trace.length;
      // What the model asked for, so a wrong answer can be traced to its tool arguments.
      this.input.logger?.log?.(`agent tool ${call.name} ${call.arguments.slice(0, 300)}`);
      const run =
        i < max
          ? await runTool(
              call.name,
              call.arguments,
              this.state,
              this.input.deps,
              (tool, error) =>
                this.input.logger?.warn(
                  `agent tool "${tool}" failed unexpectedly: ${String(error)}`,
                ),
              offered,
            )
          : {
              content: `<data>\n${JSON.stringify({ error: `Too many tool calls in one round; at most ${max} are run.` })}\n</data>`,
            };
      out.push({ role: 'tool', toolCallId: call.id, content: run.content });
      const step = this.state.trace.at(-1);
      if (step && this.state.trace.length > traced) this.input.mode?.onStep?.(step);
    }
    return out;
  }

  /** Why a "GENERAL:" answer must not stand, or null when it may. */
  generalRefusal(): string | null {
    if (this.state.queried)
      return 'You have tool results, so answer from them with citations; GENERAL: is only for answers with no data.';
    const names = this.input.names.filter((n) => n.kind !== 'competition');
    if (findKnownName(this.question, names))
      return 'The question names a player or team in the data, so it is a data question. Call the tools instead of answering with GENERAL:.';
    if (ASKS_ABOUT_LEAGUE.test(this.question))
      return 'The question asks about players or teams in this league, so it is a data question. Call the tools for that part instead of answering with GENERAL:.';
    return null;
  }

  finish(
    fields: Partial<ChatResult> &
      Pick<ChatResult, 'text' | 'source' | 'available' | 'reason' | 'fallbackCause'>,
  ): ChatResult {
    return {
      template: fields.text,
      facts: [],
      blocks: [],
      basis: COMPUTED_BASIS,
      caveats: [],
      toolsUsed: this.state.trace,
      cards: [],
      followUps: [],
      rounds: this.calls,
      model: null,
      difficulty: this.difficulty,
      kind: 'data',
      ...fields,
    };
  }

  /** What was found, said by code. */
  fallback(stop: Stop): ChatResult {
    const results = this.state.all();
    const summarise =
      this.input.mode?.summarise ??
      ((all: readonly ToolResult[]) => computedSummary(all, CHAT_LIMITS.answerMaxChars.value));
    return this.finish({
      text: summarise(results) || NO_ANSWER,
      source: 'deterministic',
      available: stop.available,
      reason: stop.reason,
      fallbackCause: stop.why,
      cards: answerCards(results),
      caveats: withRatingNotes(
        results,
        listedFigures(results),
        results.flatMap((r) => r.caveats),
      ),
    });
  }

  /** A general answer passes the validator's general profile, with one repair. */
  async general(draft: Draft, role: LlmRole, messages: LlmMessage[]): Promise<ChatResult> {
    let { text, model } = draft;
    for (let attempt = 0; ; attempt += 1) {
      const body = text.replace(GENERAL_MARKER, '').trim();
      const verdict = validate(body, {
        registry: this.state.registry,
        names: this.input.names,
        maxChars: TUNABLES.ai.agentAnswerMaxChars.value,
        maxSentences: TUNABLES.ai.agentAnswerMaxSentences.value,
        profile: 'general',
      });
      if (verdict.ok)
        return this.finish({
          text: body,
          source: 'ai',
          basis: GENERAL_BASIS,
          available: true,
          reason: null,
          fallbackCause: null,
          kind: 'general',
          model,
        });
      if (attempt > 0)
        throw new Stop(
          'validation',
          'The AI text broke the grounding rules, so the computed summary is shown.',
        );
      const again: LlmMessage[] = [
        ...messages,
        { role: 'assistant', content: text.slice(0, 2_000) },
        { role: 'user', content: chatRepairMessage(verdict.violations) },
      ];
      ({ text, model } = draftOf(await this.call(role, 'answer', again)));
    }
  }

  /** A definition is ScoutLens's own wording, so it is shown as written and no model writes. */
  glossary(): ChatResult | null {
    const results = this.state.all();
    if (results.length === 0 || results.some((r) => r.tool !== 'define_term')) return null;
    const lines: string[] = [];
    const facts: ChatFact[] = [];
    for (const r of results) {
      for (const d of r.data['definitions'] as Array<{ term: string; meaning: string }>) {
        const fact = this.state.registry.register({
          kind: 'metric',
          value: d.meaning,
          display: d.meaning,
          evidence: { toolHandle: r.handle, field: `glossary.${d.term}` },
        });
        if (facts.some((f) => f.id === fact.id)) continue;
        facts.push({
          id: fact.id,
          kind: fact.kind,
          display: fact.display,
          card_ref: null,
          field: `${r.handle} / glossary.${d.term}`,
        });
        lines.push(`${d.term}: {${fact.id}}`);
      }
    }
    const template = lines.join('\n');
    return this.finish({
      template,
      text: facts.reduce((t, f) => t.replace(`{${f.id}}`, () => f.display), template),
      facts,
      source: 'ai',
      basis: GLOSSARY_BASIS,
      kind: 'glossary',
      available: true,
      reason: null,
      fallbackCause: null,
    });
  }
}

/**
 * The looking up: tool rounds until the model says it has enough or the rounds run out. Returns a
 * finished result when there is nothing for the writer to do.
 */
async function lookUp(
  turn: Turn,
  messages: LlmMessage[],
  offered: readonly ToolDef[],
): Promise<ChatResult | null> {
  const tools = toolSpecs(offered);
  const rounds = turn.input.mode?.maxRounds ?? TUNABLES.ai.agentMaxRounds.value;
  let nudged = false;
  for (let round = 0; round < rounds; round += 1) {
    let result: LlmResult;
    try {
      result = await turn.call('lookup', 'tools', messages, { tools });
    } catch (e) {
      // With results in hand the writer can still answer from them.
      if (e instanceof LlmError && turn.state.queried) break;
      throw e;
    }
    if (result.toolCalls.length > 0) {
      messages.push(...(await turn.runCalls(result, offered)));
      continue;
    }
    const reply = draftOf(result);
    const { text } = reply;
    if (!GENERAL_MARKER.test(text) || turn.state.queried) {
      if (!turn.input.mode?.patient)
        turn.difficulty = difficultyOf(turn.question, text, turn.state.all().length);
      break;
    }
    const refusal = turn.generalRefusal();
    if (!refusal) return turn.general(reply, 'lookup', messages);
    if (nudged) break;
    nudged = true;
    messages.push({ role: 'assistant', content: text.slice(0, 2_000) });
    messages.push({ role: 'user', content: refusal });
  }
  return turn.glossary();
}

/** The clean message the writer starts from: the conversation, then the evidence. */
function writerRequest(turn: Turn, system: string): LlmMessage[] {
  const results = turn.state.all();
  const budget = Math.min(
    CHAT_LIMITS.toolResultMaxChars.value,
    Math.floor(CHAT_LIMITS.evidenceMaxChars.value / Math.max(1, results.length)),
  );
  const evidence = results.map((r) => evidenceText(r, turn.state.registry, budget));
  const failed = turn.state.trace.filter((t) => !t.ok).map((t) => `${t.tool}: ${t.note}`);
  if (failed.length > 0) evidence.push(JSON.stringify({ lookups_that_failed: failed }));
  // Told to the writer too, so the prose can say it.
  const jobs = jobsNote(results);
  if (jobs) evidence.push(JSON.stringify({ note: jobs }).replace(/</g, '\\u003c'));
  const earlier = turn.history
    .slice(0, -1)
    .map((m) => `${m.role === 'user' ? 'User' : 'Scout Desk'}: ${m.content}`);
  const content = [
    ...(earlier.length > 0 ? ['Conversation so far:', ...earlier, ''] : []),
    `Question: ${turn.question}`,
    '',
    'Evidence:',
    `<data>\n${evidence.join('\n') || 'Nothing was looked up.'}\n</data>`,
  ].join('\n');
  return [
    { role: 'system', content: system },
    { role: 'user', content },
  ];
}

/** One more round of lookups for what the writer says is missing. */
async function lookUpMore(
  turn: Turn,
  messages: LlmMessage[],
  offered: readonly ToolDef[],
  need: string,
): Promise<void> {
  messages.push({
    role: 'user',
    content: `The writer still needs: ${sanitiseUserText(need)}. Call the tools for it, or reply DONE.`,
  });
  try {
    const result = await turn.call('lookup', 'tools', messages, {
      tools: toolSpecs(offered),
    });
    if (result.toolCalls.length > 0) messages.push(...(await turn.runCalls(result, offered)));
  } catch (e) {
    if (!(e instanceof LlmError)) throw e;
  }
}

interface Writing {
  turn: Turn;
  lookupMessages: LlmMessage[];
  offered: readonly ToolDef[];
  context: string;
  pageEntities: ToolEntity[];
}

/** Writes, checks and, if need be, retries, trims or gives up on the model's words. */
async function writeAnswer({
  turn,
  lookupMessages,
  offered,
  context,
  pageEntities,
}: Writing): Promise<ChatResult> {
  const { input, state } = turn;
  const system = (allowNeed: boolean) =>
    writerBrief(allowNeed) +
    personaSuffix(input.persona) +
    (input.mode?.writeSuffix ?? '') +
    context;
  input.mode?.onWriting?.();
  let messages = writerRequest(turn, system(true));
  let { text: draft, model } = await turn.write(messages);
  const need = NEED_MARKER.exec(draft);
  if (need) {
    turn.moveUp();
    await lookUpMore(turn, lookupMessages, offered, draft.slice(need[0].length));
    input.mode?.onWriting?.();
    messages = writerRequest(turn, system(false));
    ({ text: draft, model } = await turn.write(messages));
    if (NEED_MARKER.test(draft))
      throw new Stop('output', 'The AI could not answer, so the computed summary is shown.');
  }
  // The evidence was set aside for a general explanation: half an answer.
  let leftOut = false;
  if (GENERAL_MARKER.test(draft)) {
    if (!turn.generalRefusal()) return turn.general({ text: draft, model }, 'write', messages);
    draft = draft.replace(GENERAL_MARKER, '');
    leftOut = state.queried;
  }

  const ctx: CheckContext = {
    registry: state.registry,
    entities: [...state.entities(), ...pageEntities],
    names: input.names,
    conversation: turn.history.map((m) => m.content).join('\n'),
    asked: turn.question,
  };
  const first = inspect(draft, ctx);
  if (leftOut)
    first.problems.push({
      block: null,
      code: 'format',
      message:
        'There is evidence for this question, so do not start with GENERAL:. Explain the idea in your own words in the first sentence, with no citation, then name the players or teams the evidence shows, with their figures.',
    });
  if (state.queried && dodges(turn.question, first.body))
    first.problems.push({
      block: null,
      code: 'format',
      message:
        'The question asks for your opinion, so give one: name the player or team the figures favour most in the first sentence, then say which figures you judged it by.',
    });
  let body: string | null = first.body;
  let next = first.next;
  if (first.problems.length > 0) {
    input.logger?.warn(
      `chat answer failed the check (${first.problems.map((p) => p.code).join(',')}); asking again`,
    );
    let second = first;
    let secondModel = model;
    // A strong model writes the second draft of an easy answer.
    const prefer = turn.difficulty === 'easy' ? null : model;
    turn.moveUp();
    try {
      const retried = await turn.write(
        [
          ...messages,
          { role: 'assistant', content: draft.slice(0, 4_000) },
          { role: 'user', content: retryMessage(first.problems) },
        ],
        prefer,
      );
      // A request for more lookups is a note to this code, never an answer.
      if (!NEED_MARKER.test(retried.text)) {
        second = inspect(retried.text.replace(GENERAL_MARKER, ''), ctx);
        secondModel = retried.model;
      }
    } catch (e) {
      if (!(e instanceof Stop || e instanceof LlmError)) throw e;
    }
    next = second.next;
    body = second.problems.length === 0 ? second.body : keepWhatHolds(second.body, ctx);
    if (body === null && second !== first) {
      body = keepWhatHolds(first.body, ctx);
      next = first.next;
    } else {
      model = secondModel;
    }
  }
  if (body === null) {
    input.logger?.warn('chat answer rejected by the check; served the computed summary');
    throw new Stop(
      'validation',
      'The AI text broke the grounding rules, so the computed summary is shown.',
    );
  }

  const answer = assemble(body, ctx);
  const results = state.all();
  const named = ctx.entities.filter((e) =>
    answer.facts.some((f) => f.entity_id === String(e.id) && f.kind === e.kind),
  );
  return turn.finish({
    ...answer,
    model,
    source: 'ai',
    basis: AI_BASIS,
    available: true,
    reason: null,
    fallbackCause: null,
    cards: answerCards(results),
    caveats: withRatingNotes(
      results,
      answer.facts.flatMap((f) => {
        const fact = state.registry.get(f.id);
        return fact ? [{ unit: fact.unit, label: fact.evidence.field }] : [];
      }),
      relevantCaveats(results, answer.facts, state.registry),
    ),
    followUps:
      input.mode?.followUps === false
        ? []
        : buildFollowUps({
            cited: named,
            persona: input.persona,
            asked: turn.question,
            results,
            next,
          }),
  });
}

export async function runChat(input: ChatLoopInput): Promise<ChatResult> {
  const { llm } = input;
  const history = prepareHistory(input.messages);
  const question = history.filter((m) => m.role === 'user').at(-1)?.content ?? '';
  const turn = new Turn(input, history, question);

  const refuse = (text: string, available = llm.availability().available): ChatResult =>
    turn.finish({
      text,
      source: 'deterministic',
      available,
      reason: null,
      fallbackCause: 'refused',
    });

  const screen = question ? screenQuestion(question) : null;
  if (screen) return refuse(screen.reply);
  if (!question) return refuse('Ask a question about a player or a team.');

  const availability = llm.availability();
  if (!availability.available) {
    return turn.finish({
      text: 'The AI analyst is not available right now, so there is no answer to show. The search, compare and team screens still work.',
      source: 'deterministic',
      available: false,
      reason: availability.reason ?? 'AI is not available.',
      fallbackCause: 'unavailable',
    });
  }

  const page = await describePage(input.deps, input.context);
  const context = contextLine(page.line, input.focus);
  const offered = input.tools ?? toolsForView(input.context?.view, input.focus?.scope.view);
  const lookupMessages: LlmMessage[] = [
    {
      role: 'system',
      content:
        lookupBrief() + personaLookup(input.persona) + (input.mode?.lookupSuffix ?? '') + context,
    },
    ...history.map((m): LlmMessage => ({ role: m.role, content: m.content })),
  ];

  try {
    const done = await lookUp(turn, lookupMessages, offered);
    if (done) return done;
    return await writeAnswer({
      turn,
      lookupMessages,
      offered,
      context,
      pageEntities: page.entities,
    });
  } catch (e) {
    if (e instanceof Stop) return turn.fallback(e);
    if (e instanceof LlmUnavailableError)
      return turn.fallback(new Stop('unavailable', e.reason, false));
    if (e instanceof LlmError) return turn.fallback(new Stop('provider', e.reason));
    throw e;
  }
}
