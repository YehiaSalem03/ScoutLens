/**
 * Shared by the investigate tools: resolve a team and read its match-by-match rows.
 *
 * Design position: the rows come from the SAME `xpts_by_match` card the team screen shows (built
 * for the whole season), not from a second query. The investigation therefore cannot disagree with
 * the Insights tab, and the tools stay SQL-free: a tool can only ask for filters and sorts the
 * code below knows, never for text that is run as a query (PLAN section 10: "constrained query
 * tool, no SQL").
 */
import { foldName } from '../../grounding/validator';
import { ToolInputError, type AgentDeps } from './types';

export interface TeamMatch {
  number: number;
  match_id: string;
  opponent: string | null;
  home: boolean;
  result: 'W' | 'D' | 'L';
  gf: number;
  ga: number;
  xg_for: number;
  xg_against: number;
  pts: number;
  xpts: number;
}

export interface ResolvedTeam {
  team_id: number;
  name: string;
  comp_season: string;
  competition_name: string | null;
  season_name: string | null;
  caveats: string[];
  matches: TeamMatch[];
}

export const TEAM_ARGS_HELP = 'Give team_id (from an earlier result) or team_name.';

function num(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

/** Finds the team in the league table (by id, else by name) and loads its season of matches. */
export async function loadTeamMatches(
  deps: AgentDeps,
  args: { team_id?: number | undefined; team_name?: string | undefined; comp?: string | undefined },
): Promise<ResolvedTeam> {
  if (args.team_id === undefined && !args.team_name) throw new ToolInputError(TEAM_ARGS_HELP);
  const table = await deps.teams.leagueTable(args.comp);
  let row =
    args.team_id !== undefined ? table.rows.find((r) => r.team_id === args.team_id) : undefined;
  if (!row && args.team_name) {
    const wanted = foldName(args.team_name);
    const hits = table.rows.filter((r) => foldName(r.name).includes(wanted));
    const exact = hits.filter((r) => foldName(r.name) === wanted);
    const pick = exact.length === 1 ? exact : hits;
    if (pick.length > 1)
      throw new ToolInputError(
        `"${args.team_name}" matches several teams: ${pick.map((r) => r.name).join(', ')}. Use a fuller name.`,
      );
    row = pick[0];
  }
  if (!row) throw new ToolInputError('No team in this competition-season matches that.');
  const dashboard = await deps.teams.dashboard(row.team_id, table.comp_season, 'season');
  const card = dashboard.charts.find((c) => c.id === 'xpts_by_match');
  const matches: TeamMatch[] = (card?.rows ?? []).map((r) => {
    const gf = num(r['gf']);
    const ga = num(r['ga']);
    return {
      number: num(r['number']),
      match_id: String(r['match_id'] ?? ''),
      opponent: typeof r['opponent'] === 'string' ? r['opponent'] : null,
      home: r['home'] === true,
      result: gf > ga ? 'W' : gf < ga ? 'L' : 'D',
      gf,
      ga,
      xg_for: num(r['xg_for']),
      xg_against: num(r['xg_against']),
      pts: num(r['pts']),
      xpts: num(r['xpts']),
    };
  });
  return {
    team_id: row.team_id,
    name: row.name,
    comp_season: table.comp_season,
    competition_name: table.competition_name ?? null,
    season_name: table.season_name ?? null,
    caveats: [...table.caveats, ...(card?.caveats ?? [])],
    matches,
  };
}
