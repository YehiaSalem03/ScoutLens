import { TUNABLES } from '@scoutlens/shared';
import { z } from 'zod';
import { CardBuilder } from '../../../cards/card';
import { foldName } from '../../grounding/validator';
import { defineTool } from './types';
import { loadTeamMatches, type TeamMatch } from './team-matches';

const SORTS = {
  number: (m: TeamMatch) => m.number,
  xpts: (m: TeamMatch) => m.xpts,
  points_left: (m: TeamMatch) => m.xpts - m.pts,
  xg_for: (m: TeamMatch) => m.xg_for,
  xg_against: (m: TeamMatch) => m.xg_against,
  goals_for: (m: TeamMatch) => m.gf,
  goals_against: (m: TeamMatch) => m.ga,
} as const;

const MAX_ROWS = TUNABLES.ai.queryMatchesMaxRows.value;

/**
 * A fixed vocabulary of filters and sorts, not a query language: there is no field that carries SQL
 * or an expression, so an injected instruction has nothing to execute (PLAN section 10).
 */
const schema = z.object({
  team_id: z
    .number()
    .int()
    .positive()
    .optional()
    .describe('Team id, if known.'),
  team_name: z.string().max(80).optional().describe('Team name when the id is unknown.'),
  comp: z
    .string()
    .max(40)
    .optional()
    .describe('Competition-season id; default fullest.'),
  opponent: z
    .string()
    .max(80)
    .optional()
    .describe('Opponent name contains this.'),
  venue: z.enum(['home', 'away']).optional(),
  result: z.enum(['W', 'D', 'L']).optional().describe('Result for this team.'),
  last_n: z
    .number()
    .int()
    .min(1)
    .max(TUNABLES.ai.queryMatchesMaxLastN.value)
    .optional()
    .describe('Most recent N matches, applied first.'),
  from_match: z
    .number()
    .int()
    .min(1)
    .max(TUNABLES.ai.queryMatchesMaxLastN.value)
    .optional()
    .describe('From this match number (1 = first).'),
  to_match: z
    .number()
    .int()
    .min(1)
    .max(TUNABLES.ai.queryMatchesMaxLastN.value)
    .optional()
    .describe('Up to this match number.'),
  sort: z
    .enum(Object.keys(SORTS) as [keyof typeof SORTS, ...Array<keyof typeof SORTS>])
    .optional()
    .describe('Default number (chronological).'),
  dir: z.enum(['asc', 'desc']).optional(),
  limit: z
    .number()
    .int()
    .min(1)
    .max(MAX_ROWS)
    .optional()
    .describe(`Rows to return, at most ${MAX_ROWS}. Default 10.`),
});

export const queryMatchesTool = defineTool({
  name: 'query_matches',
  description:
    "List a team's season matches with filters (opponent, home/away, result, last N, match-number range) and a sort. States the population (season, matched, shown) and the matched points and expected points. Use to check a pattern across matches.",
  schema,
  async run(args, deps) {
    const team = await loadTeamMatches(deps, args);
    const all = team.matches;
    let pool = args.last_n !== undefined ? all.slice(-args.last_n) : all;
    if (args.from_match !== undefined)
      pool = pool.filter((m) => m.number >= (args.from_match as number));
    if (args.to_match !== undefined)
      pool = pool.filter((m) => m.number <= (args.to_match as number));
    if (args.venue) pool = pool.filter((m) => m.home === (args.venue === 'home'));
    if (args.result) pool = pool.filter((m) => m.result === args.result);
    if (args.opponent) {
      const wanted = foldName(args.opponent);
      pool = pool.filter((m) => m.opponent !== null && foldName(m.opponent).includes(wanted));
    }
    const sortKey = args.sort ?? 'number';
    const dir = args.dir ?? (sortKey === 'number' ? 'asc' : 'desc');
    const sorted = [...pool].sort(
      (a, b) => (dir === 'asc' ? 1 : -1) * (SORTS[sortKey](a) - SORTS[sortKey](b)),
    );
    const shown = sorted.slice(0, args.limit ?? 10);

    const sum = (pick: (m: TeamMatch) => number): number => pool.reduce((s, m) => s + pick(m), 0);
    const population = new CardBuilder({
      id: 'match_population',
      title: `${team.name}: matches selected`,
      type: 'kpi',
      subtitle: `${team.competition_name ?? team.comp_season}${team.season_name ? ` ${team.season_name}` : ''}`,
      kpis: [
        { id: 'season_matches', label: 'Matches in the season', value: all.length },
        { id: 'matched', label: 'Matches that fit the filters', value: pool.length },
        { id: 'shown', label: 'Matches listed', value: shown.length },
        ...(pool.length > 0
          ? [
              {
                id: 'matched_points',
                label: 'Points won in the matched matches',
                value: sum((m) => m.pts),
              },
              {
                id: 'matched_xpts',
                label: 'Expected points in the matched matches',
                value: sum((m) => m.xpts),
              },
            ]
          : []),
      ],
    });
    const list = new CardBuilder({
      id: 'matches_listed',
      title: `${team.name}: matches`,
      type: 'table',
      subtitle: `${shown.length} of ${pool.length} matching matches`,
      rows: shown.map((m) => ({
        label: `Match ${m.number} ${m.home ? 'against' : 'at'} ${m.opponent ?? 'an opponent'}`,
        match_number: m.number,
        match_id: m.match_id,
        result: m.result,
        gf: m.gf,
        ga: m.ga,
        xg_for: m.xg_for,
        xg_against: m.xg_against,
        pts: m.pts,
        xpts: m.xpts,
      })),
      emptyReason: shown.length === 0 ? 'No match fits those filters.' : null,
      meta: { season_matches: all.length, matched: pool.length, shown: shown.length },
    });
    return {
      title: `Queried matches for ${team.name} (${shown.length} of ${pool.length})`,
      summary:
        pool.length === 0
          ? `${team.name}: no match fits those filters (the season has ${all.length}).`
          : `${team.name}: ${pool.length} of ${all.length} season matches fit the filters, worth ${sum((m) => m.pts)} points against ${sum((m) => m.xpts).toFixed(1)} expected.`,
      entities: [{ kind: 'team', id: team.team_id, name: team.name }],
      cards: [population.toCard(), list.toCard()],
      caveats: team.caveats,
    };
  },
});
