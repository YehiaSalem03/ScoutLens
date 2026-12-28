/**
 * Everything about one team, for `team_report`.
 *
 * The figures are the rows the team page reads, ranked as it ranks them. Why the
 * results differ from the chances comes from the same bridge the page draws (`gdBridge`), with the
 * direction put in words so a sign cannot be read the wrong way round.
 */
import { TUNABLES, gdBridge } from '@scoutlens/shared';
import type { Db } from '../../../data/duckdb.service';
import type { TeamSeasonRow } from '../../../teams/context';
import { ToolInputError } from '../tools/types';
import { Entities, figure, type DataOutcome } from './figures';
import { findTeam } from './resolve';
import {
  readBlocks,
  readFormations,
  readHomeAway,
  readLeaguePlace,
  readMetricLeaders,
  readPositionStrength,
  readRatedGroups,
  readSeasonRow,
  readSetPieces,
  readTopScorers,
} from './team-report.reads';
import {
  blocksSection,
  formationsSection,
  homeAwaySection,
  leadersSection,
  positionsSection,
  resultsSection,
  setPiecesSection,
  styleSection,
  teamFigures,
} from './team-report.sections';

export interface TeamReportArgs {
  name: string;
  comp?: string | undefined;
}

/** Plain direction of a figure where plus is good for the team. */
export function direction(value: number): string {
  if (value === 0) return 'neither way';
  return value > 0 ? 'in their favour' : 'against them';
}

/**
 * Which part moved the results more. Below the gap the team page calls out, neither did: naming a
 * part anyway had a model blame a whole season on 1.4 goals of finishing.
 */
export function largerPart(finishing: number, goalkeeping: number): string {
  const [own, other] = [Math.abs(finishing), Math.abs(goalkeeping)];
  if (Math.max(own, other) < TUNABLES.teamView.finishingActionGoals.value)
    return 'neither: both are too small to explain the season';
  return own >= other ? 'their own finishing' : 'goalkeeping and opponent finishing';
}

/** Why the results differ from the chances; null without expected goals to measure it by. */
function driversSection(team: string, s: TeamSeasonRow) {
  const b = gdBridge({
    gf: s.gf,
    ga: s.ga,
    ownGoalsFor: s.own_goals_for,
    ownGoalsAgainst: s.own_goals_against,
    xgFor: s.xg_for,
    xgAgainst: s.xg_against,
  });
  const driver = (value: number, label: string) => ({
    goals: figure(value, `${team} goals from ${label}`, 'goals', { driver: true }),
    direction: direction(value),
  });
  if (s.xg_for === null || s.xg_against === null) return null;
  return {
    own_finishing: driver(b.finishing, 'their own finishing'),
    goalkeeping_and_opponent_finishing: driver(
      b.goalkeepingAndOppositionFinishing,
      'goalkeeping and opponent finishing',
    ),
    larger_part: largerPart(b.finishing, b.goalkeepingAndOppositionFinishing),
  };
}

async function keyPlayers(db: Db, entities: Entities, id: number, comp: string) {
  const goals = leadersSection(entities, await readTopScorers(db, id, comp), 'goals', 'goals');
  const byMetric = async (metric: string, label: string, unit: string) =>
    leadersSection(entities, await readMetricLeaders(db, id, comp, metric), label, unit);
  return {
    goals,
    assists: await byMetric('assists', 'assists', 'assists'),
    expected_assists: await byMetric('xa', 'expected assists', 'xA'),
    overall_value: await byMetric('vaep', 'VAEP in the season', 'VAEP'),
    tackles_won: await byMetric('tackles_won', 'tackles won', 'tackles'),
  };
}

export async function teamReport(db: Db, args: TeamReportArgs): Promise<DataOutcome> {
  const found = await findTeam(db, args.name, args.comp);
  if ('ambiguous' in found) return found.ambiguous;
  const { team_id: id, comp_season: comp } = found.team;
  const entities = new Entities();
  const team = entities.team(id, found.team.name) as string;

  const s = await readSeasonRow(db, id, comp);
  if (!s) throw new ToolInputError(`No season figures for ${team}.`);
  const place = await readLeaguePlace(db, id, comp);
  const words = teamFigures(team, place?.teams ?? 0);
  const drivers = driversSection(team, s);

  const formations = await readFormations(db, id, comp);
  const positions = await readPositionStrength(db, id, comp);
  const rated = await readRatedGroups(db, comp);
  const setPieces = await readSetPieces(db, id, comp);
  const homeAway = await readHomeAway(db, id, comp);
  const blocks = await readBlocks(db, id, comp);
  const players = await keyPlayers(db, entities, id, comp);

  return {
    title: `Report on ${team}`,
    data: {
      team,
      results: resultsSection(words, s, place?.rank),
      ...(drivers ? { drivers } : {}),
      style: styleSection(words, s),
      formations: formationsSection(words, formations),
      position_strength_best_first: positionsSection(words, positions, rated),
      set_pieces: setPiecesSection(words, setPieces),
      home_away: homeAwaySection(words, homeAway),
      season_in_blocks: blocksSection(words, blocks),
      key_players: players,
    },
    entities: entities.all(),
    caveats: [],
  };
}
