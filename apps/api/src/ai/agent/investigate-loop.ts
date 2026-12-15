/**
 * Investigate: the chat loop pointed at one team's season, with a streamed step trace.
 *
 * Design position: this is NOT a second agent. It is `runChat` with a different brief, a larger
 * round budget and a different deterministic fallback, so an investigation passes through exactly
 * the same gates as every other AI text (validator rules 1 to 8, one repair, render, Corpus check)
 * and can degrade the same way. What differs is the contract with the reader: each tool call is
 * reported as a step while it happens (NDJSON, section 7), and when the model is unavailable or
 * rejected the answer is the flagged steps listed (PLAN section 10: "investigate = the flagged
 * steps listed"), which is the useful part of an investigation anyway.
 */
import { TUNABLES } from '@scoutlens/shared';
import type { AgentState, ToolTrace } from './agent-state';
import { runChat, type ChatLlm, type ChatResult } from './chat-loop';
import type { KnownName } from '../grounding/validator';
import { INVESTIGATE_TOOLS, type AgentDeps } from './tools';

export const DEFAULT_QUESTION =
  "Where did this team's season change, and what do the matches around that point show?";

/** Added to the chat brief; says how to investigate, not what to conclude. */
export const INVESTIGATE_BRIEF = [
  "\nYou are investigating one team's season from its match-by-match data. The team is the page context id.",
  'Procedure: first call flag_series for xpts, then for xg_for and xg_against, with that team id. Then call query_matches to check the flagged stretch against the rest (a match-number range, home or away, results) before you claim a pattern.',
  'Name the largest steps and what the matches around them show. For any pattern say how many matches it rests on (the population is in the query_matches result). If nothing stands out, say so.',
  'Describe what changed; do not claim why unless a placeholder of kind "cause" supports it.',
].join('\n');

export interface InvestigateInput {
  llm: ChatLlm;
  deps: AgentDeps;
  names: readonly KnownName[];
  teamId: number;
  comp?: string | undefined;
  question?: string | undefined;
  onStep?: (step: ToolTrace) => void;
  aborted?: () => boolean;
  logger?: { warn(message: string): void; log?(message: string): void };
}

/** The flagged steps listed, as the deterministic answer. */
export function summariseFlags(state: AgentState): string {
  const flagged = [...state.results.values()]
    .filter((r) => r.tool === 'flag_series')
    .map((r) => r.outcome.summary);
  if (flagged.length > 0) return flagged.join(' ');
  const any = [...state.results.values()].slice(0, 3).map((r) => r.outcome.summary);
  return any.join(' ');
}

export function runInvestigate(input: InvestigateInput): Promise<ChatResult> {
  return runChat({
    llm: input.llm,
    deps: input.deps,
    names: input.names,
    messages: [{ role: 'user', content: input.question?.trim() || DEFAULT_QUESTION }],
    tools: INVESTIGATE_TOOLS,
    context: { view: 'team', id: input.teamId, ...(input.comp ? { comp: input.comp } : {}) },
    ...(input.logger ? { logger: input.logger } : {}),
    mode: {
      systemSuffix: INVESTIGATE_BRIEF,
      maxRounds: TUNABLES.ai.investigateMaxRounds.value,
      kinds: { tools: 'investigation', answer: 'investigation' },
      summarise: summariseFlags,
      ...(input.onStep ? { onStep: input.onStep } : {}),
      ...(input.aborted ? { aborted: input.aborted } : {}),
    },
  });
}
