import type { z } from 'zod';
import type { CompareService } from '../../../compare/compare.service';
import type { MatchesService } from '../../../matches/matches.service';
import type { PlayersService } from '../../../players/players.service';
import type { SearchService } from '../../../search/search.service';
import type { SimilarityService } from '../../../similarity/similarity.service';
import type { SquadLabService } from '../../../squad-lab/squad-lab.service';
import type { TeamsService } from '../../../teams/teams.service';
import type { ToolOutcome } from '../agent-state';
import type { DataOutcome } from '../data/figures';
import type { ScoutDataService } from '../data/scout-data.service';

/**
 * The read-only services the tools call. `Pick` narrows each to the methods a tool may use, so a
 * tool cannot reach a writer (there are none) and tests pass plain objects. Tools go through the
 * same services as the REST endpoints, so the chat can never show a figure the screens do not.
 */
export interface AgentDeps {
  search: Pick<SearchService, 'searchPlayers'>;
  players: Pick<
    PlayersService,
    'header' | 'dashboard' | 'shotExplanations' | 'pitch' | 'topActions'
  >;
  compare: Pick<CompareService, 'compare'>;
  similarity: Pick<SimilarityService, 'similar'>;
  teams: Pick<TeamsService, 'leagueTable' | 'header' | 'dashboard'>;
  squadLab: Pick<SquadLabService, 'whatIf'>;
  matches: Pick<MatchesService, 'detail' | 'stats'>;
  data: DataDeps['data'];
}

export interface ToolDef {
  name: string;
  description: string;
  /** Validates the model's raw arguments; a failure is returned to the model as a tool result. */
  schema: z.ZodType;
  run(args: unknown, deps: AgentDeps): Promise<ToolOutcome | DataOutcome>;
}

/** A tool that draws cards from the page services. */
export interface CardToolDef extends ToolDef {
  run(args: unknown, deps: AgentDeps): Promise<ToolOutcome>;
}

/** Binds the argument type to the schema once, so each tool's `run` is typed from it. */
export function defineTool<S extends z.ZodType>(def: {
  name: string;
  description: string;
  schema: S;
  run: (args: z.infer<S>, deps: AgentDeps) => Promise<ToolOutcome>;
}): CardToolDef {
  return def as unknown as CardToolDef;
}

/** What the data tools read. */
export interface DataDeps {
  data: Pick<
    ScoutDataService,
    'rankPlayers' | 'playerReport' | 'teamReport' | 'rankTeams' | 'findMatches'
  >;
}

/** A tool that returns structured rows of figures, for the citation layer to number. */
export interface DataToolDef {
  name: string;
  description: string;
  schema: z.ZodType;
  run(args: unknown, deps: DataDeps): Promise<DataOutcome>;
}

export function defineDataTool<S extends z.ZodType>(def: {
  name: string;
  description: string;
  schema: S;
  run: (args: z.infer<S>, deps: DataDeps) => Promise<DataOutcome>;
}): DataToolDef {
  return def as unknown as DataToolDef;
}

/** Position-group and role text for an entity descriptor (no digits: see ToolEntity). */
export function describePlayer(position: string | null, role: string | null): string | undefined {
  const parts = [position ? `position ${position}` : null, role ? `role ${role}` : null].filter(
    Boolean,
  );
  return parts.length > 0 ? parts.join(', ') : undefined;
}

/** A failure whose message is safe and useful to show the model ("No team matches that"). Anything else is generic. */
export class ToolInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ToolInputError';
  }
}
