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
import { EMIT_CHART_DESCRIPTION, emitChart, emitChartSchema } from '../emit-chart';
import { comparePlayersTool } from './compare-players';
import { defineTermTool } from './define-term';
import { findSimilarTool } from './find-similar';
import { flagSeriesTool } from './flag-series';
import { getCardTool } from './get-card';
import { playerProfileTool } from './player-profile';
import { queryMatchesTool } from './query-matches';
import { registerOutcome, renderForModel } from './register';
import { searchPlayersTool } from './search-players';
import { squadWhatIfTool } from './squad-whatif';
import { teamSummaryTool } from './team-summary';
import { ToolInputError, type AgentDeps, type ToolDef } from './types';

/** Data tools, including the two investigate tools (`flag_series`, `query_matches`). */
export const DATA_TOOLS: readonly ToolDef[] = [
  defineTermTool,
  searchPlayersTool,
  playerProfileTool,
  comparePlayersTool,
  findSimilarTool,
  teamSummaryTool,
  squadWhatIfTool,
  getCardTool,
  flagSeriesTool,
  queryMatchesTool,
];

export const EMIT_CHART = 'emit_chart';

function jsonSchema(schema: z.ZodType): Record<string, unknown> {
  const out = z.toJSONSchema(schema) as Record<string, unknown>;
  delete out['$schema'];
  return out;
}

/** The tool specs sent to the model. */
export function toolSpecs(tools: readonly ToolDef[] = DATA_TOOLS): LlmToolSpec[] {
  return [
    ...tools.map((t) => ({
      name: t.name,
      description: t.description,
      parameters: jsonSchema(t.schema),
    })),
    {
      name: EMIT_CHART,
      description: EMIT_CHART_DESCRIPTION,
      parameters: jsonSchema(emitChartSchema),
    },
  ];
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
  let args: unknown;
  try {
    args = rawArguments.trim() === '' ? {} : JSON.parse(rawArguments);
  } catch {
    state.trace.push({
      tool: name,
      handle: null,
      ok: false,
      note: 'Arguments were not valid JSON.',
    });
    return { ok: false, content: errorContent('Arguments were not valid JSON.') };
  }

  if (name === EMIT_CHART) {
    const parsed = emitChartSchema.safeParse(args);
    if (!parsed.success) {
      const message = safeMessage(parsed.error).message;
      state.trace.push({ tool: name, handle: null, ok: false, note: message });
      return { ok: false, content: errorContent(message) };
    }
    const reply = emitChart(parsed.data, state);
    state.trace.push({ tool: name, handle: parsed.data.handle, ok: reply.ok, note: reply.message });
    return {
      ok: reply.ok,
      content: reply.ok
        ? `<data>\n${JSON.stringify({ ok: true, message: reply.message })}\n</data>`
        : errorContent(reply.message),
    };
  }

  const tool = tools.find((t) => t.name === name);
  if (!tool) {
    state.trace.push({ tool: name, handle: null, ok: false, note: 'Unknown tool.' });
    return {
      ok: false,
      content: errorContent(
        `Unknown tool "${name}". Tools: ${[...tools.map((t) => t.name), EMIT_CHART].join(', ')}.`,
      ),
    };
  }
  try {
    const parsed = tool.schema.parse(args);
    const outcome = await tool.run(parsed, deps);
    const handle = state.nextHandle();
    const { stored, view } = registerOutcome(state, handle, tool.name, outcome);
    state.results.set(handle, stored);
    state.trace.push({ tool: name, handle, ok: true, note: outcome.title });
    return { ok: true, content: renderForModel(view) };
  } catch (error) {
    const { message, known } = safeMessage(error);
    if (!known) onUnexpected(name, error);
    state.trace.push({ tool: name, handle: null, ok: false, note: message });
    return { ok: false, content: errorContent(message) };
  }
}

export { AgentState };
export type { AgentDeps, ToolDef };
