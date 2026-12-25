/**
 * The agent's tool registry: named, read-only tools with zod-validated arguments, plus the
 * dispatcher the loop calls.
 *
 * Design position: a tool failure is DATA for the model, not an exception for the turn (PLAN
 * section 4: "tool error returned as a tool result"). Bad arguments, an unknown id, a service
 * error: each comes back as `{"error": ...}` so the model can retry or explain. Only messages that
 * are safe to show are passed through (validation text, HTTP exceptions); anything else becomes a
 * generic failure and is logged by the caller, so a stack trace or a SQL string never reaches the
 * model or the user.
 */
import { HttpException } from '@nestjs/common';
import { ZodError, z } from 'zod';
import type { LlmToolSpec } from '../../llm/types';
import { AgentState } from '../agent-state';
import { defineTermTool } from './define-term';
import { explainShotTool } from './explain-shot';
import { findMatchesTool } from './find-matches';
import { flagSeriesTool } from './flag-series';
import { getCardTool } from './get-card';
import { playerReportTool } from './player-report';
import { queryMatchesTool } from './query-matches';
import { rankPlayersTool } from './rank-players';
import { rankTeamsTool } from './rank-teams';
import { evidenceText, toResult } from './register';
import { squadWhatIfTool } from './squad-whatif';
import { teamReportTool } from './team-report';
import { topActionsTool } from './top-actions';
import { ToolInputError, type AgentDeps, type ToolDef } from './types';

/** The five tools every persona and page gets. */
export const MAIN_TOOLS: readonly ToolDef[] = [
  rankPlayersTool,
  playerReportTool,
  teamReportTool,
  rankTeamsTool,
  findMatchesTool,
];

export const DATA_TOOLS: readonly ToolDef[] = [
  ...MAIN_TOOLS,
  defineTermTool,
  getCardTool,
  squadWhatIfTool,
  explainShotTool,
  topActionsTool,
  flagSeriesTool,
  queryMatchesTool,
];

const byName = (names: readonly string[]): readonly ToolDef[] =>
  names.flatMap((n) => DATA_TOOLS.filter((t) => t.name === n));

/** Views whose questions are about one player's shots and actions. */
const SHOT_VIEWS = new Set(['player', 'report', 'similar', 'replay', 'match']);
/** Views with no squad to change. */
const NO_SWAP_VIEWS = new Set(['player', 'report', 'similar', 'replay', 'match', 'compare']);
/** Views get_card can read. */
export const GET_CARD_VIEWS = new Set(['player', 'team', 'compare', 'match']);

/**
 * The tools worth sending for a page. Each schema costs input tokens on every looking-up call, so
 * beyond the main five a page only gets what its questions use: the card reader only while a card
 * is in focus.
 */
export function toolsForView(view: string | undefined, focusView?: string): readonly ToolDef[] {
  const at = view ?? 'home';
  return [
    ...MAIN_TOOLS,
    ...byName([
      'define_term',
      ...(SHOT_VIEWS.has(at) ? ['explain_shot', 'top_actions'] : []),
      ...(NO_SWAP_VIEWS.has(at) ? [] : ['run_squad_whatif']),
      ...(focusView && GET_CARD_VIEWS.has(focusView) ? ['get_card'] : []),
    ]),
  ];
}

/** What the investigation uses: the two series tools, the team and its matches, and terms. */
export const INVESTIGATE_TOOLS: readonly ToolDef[] = byName([
  'team_report',
  'find_matches',
  'flag_series',
  'query_matches',
  'define_term',
]);

/**
 * Bounds the model gains nothing from: string lengths, the integer ceiling and `additionalProperties: false`. They only cost input
 * tokens on every call; the tool's zod schema still enforces them when the arguments come back.
 */
function slim(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(slim);
  if (node === null || typeof node !== 'object') return node;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(node)) {
    if (key === 'maxLength' || key === 'minLength') continue;
    if (key === 'additionalProperties' && value === false) continue;
    if (key === 'maximum' && value === Number.MAX_SAFE_INTEGER) continue;
    if (key === 'exclusiveMinimum' && value === 0) continue;
    out[key] = slim(value);
  }
  return out;
}

function jsonSchema(schema: z.ZodType): Record<string, unknown> {
  const out = z.toJSONSchema(schema) as Record<string, unknown>;
  delete out['$schema'];
  return slim(out) as Record<string, unknown>;
}

/** The tool specs sent to the model. */
export function toolSpecs(tools: readonly ToolDef[] = DATA_TOOLS): LlmToolSpec[] {
  return tools.map((t) => ({
    name: t.name,
    description: t.description,
    parameters: jsonSchema(t.schema),
  }));
}

export interface ToolRun {
  /** The tool message content (data inside `<data>`). */
  content: string;
  ok: boolean;
}

function safeMessage(error: unknown): { message: string; known: boolean } {
  if (error instanceof ZodError) {
    return {
      message: `Invalid arguments: ${error.issues.map((i) => `${i.path.join('.') || 'arguments'}: ${i.message}`).join('; ')}`,
      known: true,
    };
  }
  if (error instanceof HttpException) return { message: error.message, known: true };
  // Lookup failures use ToolInputError (user-safe); a plain Error may carry SQL or paths, so it is not echoed.
  if (error instanceof ToolInputError) return { message: error.message, known: true };
  return { message: 'The tool failed.', known: false };
}

function errorContent(message: string): string {
  return `<data>\n${JSON.stringify({ error: message })}\n</data>`;
}

/** Runs one tool call. Never throws: every failure is a result the model can read. */
export async function runTool(
  name: string,
  rawArguments: string,
  state: AgentState,
  deps: AgentDeps,
  onUnexpected: (tool: string, error: unknown) => void = () => undefined,
  tools: readonly ToolDef[] = DATA_TOOLS,
): Promise<ToolRun> {
  const failed = (message: string, content = message): ToolRun => {
    state.trace.push({ tool: name, handle: null, ok: false, note: message });
    return { ok: false, content: errorContent(content) };
  };
  let args: unknown;
  try {
    args = rawArguments.trim() === '' ? {} : JSON.parse(rawArguments);
  } catch {
    return failed('Arguments were not valid JSON.');
  }

  const tool = tools.find((t) => t.name === name);
  if (!tool) {
    return failed(
      'Unknown tool.',
      `Unknown tool "${name}". Tools: ${tools.map((t) => t.name).join(', ')}.`,
    );
  }
  try {
    const parsed = tool.schema.parse(args);
    const outcome = await tool.run(parsed, deps);
    const handle = state.nextHandle();
    const result = toResult(handle, tool.name, parsed, outcome);
    state.results.set(handle, result);
    state.trace.push({ tool: name, handle, ok: true, note: outcome.title });
    const text = evidenceText(result, state.registry, undefined, true);
    return { ok: true, content: `<data>\n${text}\n</data>` };
  } catch (error) {
    const { message, known } = safeMessage(error);
    if (!known) onUnexpected(name, error);
    return failed(message);
  }
}

export { AgentState };
export type { AgentDeps, ToolDef };
