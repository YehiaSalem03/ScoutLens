/**
 * Investigate: the chat engine pointed at one team's season, with a streamed step trace.
 *
 * Design position: this is NOT a second agent. It is `runChat` with its own instructions, a larger
 * round budget and a different computed summary, so an investigation passes through exactly the
 * same checks as every other chat answer and can degrade the same way. What differs is the
 * contract with the reader: each tool call is reported as a step while it happens (NDJSON, section
 * 7), and when no model's words can be shown the answer is the flagged steps listed (PLAN section
 * 10: "investigate = the flagged steps listed"), which is the useful part of an investigation.
 */
import { TUNABLES } from '@scoutlens/shared';
import type { ToolTrace } from './agent-state';
import { runChat, type ChatLlm, type ChatResult } from './chat-loop';
import type { KnownName } from '../grounding/validator';
import { CHAT_LIMITS } from '../limits';
import type { ToolResult } from './results';
import { computedSummary } from './summary';
import { INVESTIGATE_TOOLS, type AgentDeps } from './tools';

export const DEFAULT_QUESTION =
  "Where did this team's season change, and what do the matches around that point show?";

/** Added to the looking-up brief; says how to investigate, not what to conclude. */
export const INVESTIGATE_BRIEF = [
  "\nYou are investigating one team's season from its match-by-match data. The team is the one on the page.",
  'Procedure: first call flag_series for xpts, then for xg_for and xg_against, with that team id. Then call query_matches to check the flagged stretch against the rest (a match-number range, home or away, results).',
].join('\n');

/** Added to the writer's brief. */
export const INVESTIGATE_WRITING = [
  "\nThis is an investigation of one team's season. Name the largest steps and what the matches around them show; for any pattern say how many matches it rests on. If nothing stands out, say so.",
  'Describe what changed; do not claim why unless a driver figure is cited with it.',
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

/** The flagged steps listed, as the computed answer. */
export function summariseFlags(results: readonly ToolResult[]): string {
  const flagged = results.filter((r) => r.tool === 'flag_series');
  return computedSummary(
    flagged.length > 0 ? flagged : results.slice(0, 3),
    CHAT_LIMITS.answerMaxChars.value,
  );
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
      lookupSuffix: INVESTIGATE_BRIEF,
      writeSuffix: INVESTIGATE_WRITING,
      maxRounds: TUNABLES.ai.investigateMaxRounds.value,
      kinds: { tools: 'investigation', answer: 'investigation' },
      summarise: summariseFlags,
      followUps: false,
      ...(input.onStep ? { onStep: input.onStep } : {}),
      ...(input.aborted ? { aborted: input.aborted } : {}),
    },
  });
}
