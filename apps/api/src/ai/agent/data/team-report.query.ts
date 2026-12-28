/**
 * Everything about one team, for `team_report`.
 *
 * Design position: the figures are the rows the team page reads, ranked as it ranks them. Why the
 * results differ from the chances comes from the same bridge the page draws (`gdBridge`), with the
 * direction put in words so a sign cannot be read the wrong way round.
 */
import { blockMarks } from './block-marks';
import {
  formationLabel,
  TUNABLES,
  type Band,
  type PositionGroupId,
  type RatingGroupId,
} from '@scoutlens/shared';
import type { Db, SqlValue } from '../../../data/duckdb.service';
import { ratingGroupsOf } from '../../../players/rating-card';
import { POSITION_LABELS, type TeamSeasonRow } from '../../../teams/context';
import { gdBridge } from '../../../teams/gd-bridge';
import { statusOf, type PositionStatus } from '../../../teams/weak-positions';
import { ToolInputError } from '../tools/types';
import {
  rankBand,
  SET_PIECE_WORDS,
  Entities,
  figure,
  RATING_UNIT,
  shownName,
  type DataOutcome,
  type Figure,
} from './figures';
import { findTeam } from './resolve';

export interface TeamReportArgs {
  name: string;
  comp?: string | undefined;
}

/** The band word that says what the team page's status says. */
const STATUS_BANDS: Record<PositionStatus, Band> = {
  weak: 'below_average',
  typical: 'average',
  strong: 'good',
};

const BLOCK_SIZE = 5;
const KEY_PLAYERS = 3;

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

interface SumRow {
  matches: number;
  wins: number;
  draws: number;
  losses: number;
  pts: number;
  xpts: number | null;
  gf: number;
  ga: number;
  xg_for: number | null;
  xg_against: number | null;
}

const SUMS = `
  count(*)::INTEGER AS matches,
  count(*) FILTER (WHERE tm.gf > tm.ga)::INTEGER AS wins,
  count(*) FILTER (WHERE tm.gf = tm.ga)::INTEGER AS draws,
  count(*) FILTER (WHERE tm.gf < tm.ga)::INTEGER AS losses,
  sum(tm.pts)::INTEGER AS pts, sum(tm.xpts)::DOUBLE AS xpts,
  sum(tm.gf)::INTEGER AS gf, sum(tm.ga)::INTEGER AS ga,
  sum(tm.xg_for)::DOUBLE AS xg_for, sum(tm.xg_against)::DOUBLE AS xg_against`;

export async function teamReport(db: Db, args: TeamReportArgs): Promise<DataOutcome> {
  const found = await findTeam(db, args.name, args.comp);
  if ('ambiguous' in found) return found.ambiguous;
  const { team_id: id, comp_season: comp } = found.team;
  const entities = new Entities();
  const team = entities.team(id, found.team.name) as string;

  const [s] = await db.all<TeamSeasonRow>(
    `SELECT team_id::INTEGER AS team_id, comp_season, matches::INTEGER AS matches,
            pts::INTEGER AS pts, gf::INTEGER AS gf, ga::INTEGER AS ga,
            own_goals_for::INTEGER AS own_goals_for, own_goals_against::INTEGER AS own_goals_against,
            xg_for, xg_against, xpts, ppda, field_tilt, directness, npxg_per_shot,
            high_turnovers::INTEGER AS high_turnovers,
            league_rank_xg_for::INTEGER AS league_rank_xg_for,
            league_rank_xg_against::INTEGER AS league_rank_xg_against,
            league_rank_xpts::INTEGER AS league_rank_xpts,
            league_rank_ppda::INTEGER AS league_rank_ppda,
            league_rank_field_tilt::INTEGER AS league_rank_field_tilt,
            league_rank_directness::INTEGER AS league_rank_directness,
            league_rank_npxg_per_shot::INTEGER AS league_rank_npxg_per_shot,
            league_rank_high_turnovers::INTEGER AS league_rank_high_turnovers
     FROM team_season WHERE team_id = ? AND comp_season = ?`,
    [id, comp],
  );
  if (!s) throw new ToolInputError(`No season figures for ${team}.`);
  // The order the league table and the team header use.
  const [place] = await db.all<{ rank: number; teams: number }>(
    `SELECT rank, teams FROM (
       SELECT team_id, (row_number() OVER (ORDER BY pts DESC, (gf - ga) DESC, gf DESC, team_id))::INTEGER AS rank,
              (count(*) OVER ())::INTEGER AS teams
       FROM team_season WHERE comp_season = ?) WHERE team_id = ?`,
    [comp, id],
  );
  const league = place?.teams ?? 0;

  const own = (value: number | null | undefined, label: string, unit = ''): Figure | null =>
    figure(value, `${team} ${label}`, unit);
  const ranked = (
    value: number | null,
    rank: number | null,
    label: string,
    unit = '',
    note?: string,
    /** A rank of quality, where 1st is best, not one of style. */
    quality = false,
  ) => ({
    value: own(value, label, unit),
    league_rank: figure(rank, `${team} ${label}, league rank of ${league}`, 'rank', {
      band: quality ? rankBand(rank, league) : null,
    }),
    ...(note ? { note } : {}),
  });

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
  const drivers =
    s.xg_for === null || s.xg_against === null
      ? null
      : {
          own_finishing: driver(b.finishing, 'their own finishing'),
          goalkeeping_and_opponent_finishing: driver(
            b.goalkeepingAndOppositionFinishing,
            'goalkeeping and opponent finishing',
          ),
          larger_part: largerPart(b.finishing, b.goalkeepingAndOppositionFinishing),
        };

  const formations = await db.all<{ formation: string; n: number }>(
    `SELECT f.formation, count(*)::INTEGER AS n
     FROM team_match_formation f JOIN matches m ON m.match_id = f.match_id
     WHERE f.team_id = ? AND m.comp_season = ?
     GROUP BY f.formation ORDER BY n DESC, f.formation LIMIT 3`,
    [id, comp],
  );
  const positions = await db.all<{
    position_group: PositionGroupId;
    percentile: number | null;
  }>(
    `SELECT position_group, weighted_percentile AS percentile FROM position_strength
     WHERE team_id = ? AND comp_season = ?
     ORDER BY weighted_percentile DESC NULLS LAST, position_group`,
    [id, comp],
  );
  // Where the build rated centre-backs or midfielders, their strength is an average rating.
  const rated = await db.all<{ rating_group: RatingGroupId }>(
    'SELECT DISTINCT rating_group FROM player_rating WHERE comp_season = ? AND is_primary',
    [comp],
  );
  const onRating = (position: PositionGroupId) =>
    ratingGroupsOf(position).some((g) => rated.some((r) => r.rating_group === g));
  const setPieces = await db.all<{
    side: 'for' | 'against';
    shots: number;
    goals: number;
    xg: number | null;
    rank: number | null;
  }>(
    `SELECT side, shots::INTEGER AS shots, goals::INTEGER AS goals, xg, rank_xg::INTEGER AS rank
     FROM team_set_piece WHERE team_id = ? AND comp_season = ? AND origin = 'set_pieces'
     ORDER BY side DESC`,
    [id, comp],
  );
  const homeAway = await db.all<SumRow & { home: boolean }>(
    `SELECT (m.home_team_id = tm.team_id) AS home, ${SUMS}
     FROM team_match tm JOIN matches m ON m.match_id = tm.match_id
     WHERE tm.team_id = ? AND m.comp_season = ? GROUP BY home ORDER BY home DESC`,
    [id, comp],
  );
  const blocks = await db.all<SumRow & { first: number; last: number }>(
    `WITH tm AS (
       SELECT tm.*, (row_number() OVER (ORDER BY m.match_date, tm.match_id))::INTEGER AS n
       FROM team_match tm JOIN matches m ON m.match_id = tm.match_id
       WHERE tm.team_id = ? AND m.comp_season = ?
     )
     SELECT min(n)::INTEGER AS first, max(n)::INTEGER AS last, ${SUMS}
     FROM tm GROUP BY (n - 1) // ${BLOCK_SIZE} ORDER BY first`,
    [id, comp],
  );

  const sums = (r: SumRow, where: string) => ({
    points: own(r.pts, `points, ${where}`, 'points'),
    expected_points: own(r.xpts, `expected points, ${where}`, 'points'),
    goals_for: own(r.gf, `goals scored, ${where}`, 'goals'),
    goals_against: own(r.ga, `goals conceded, ${where}`, 'goals'),
    xg_for: own(r.xg_for, `xG created, ${where}`, 'xG'),
    xg_against: own(r.xg_against, `xG conceded, ${where}`, 'xG'),
  });

  const leaders = async (sql: string, values: SqlValue[], label: string, unit: string) => {
    const rows = await db.all<{
      player_id: number;
      name: string;
      nickname: string | null;
      value: number;
    }>(`${sql} ORDER BY value DESC, p.name LIMIT ${KEY_PLAYERS}`, values);
    return rows.map((r) => {
      const name = entities.player(r.player_id, shownName(r));
      return { name, value: figure(r.value, `${name} ${label}`, unit) };
    });
  };
  const byMetric = (metric: string, label: string, unit: string) =>
    leaders(
      `SELECT p.player_id::INTEGER AS player_id, p.name, p.nickname, sm.total AS value
       FROM player_season ps
       JOIN player_season_metric sm ON sm.comp_season = ps.comp_season AND sm.player_id = ps.player_id AND sm.metric_id = ?
       JOIN players p ON p.player_id = ps.player_id
       WHERE ps.team_id = ? AND ps.comp_season = ? AND sm.total > 0`,
      [metric, id, comp],
      label,
      unit,
    );
  const keyPlayers = {
    goals: await leaders(
      `SELECT p.player_id::INTEGER AS player_id, p.name, p.nickname, count(*)::DOUBLE AS value
       FROM shots s JOIN matches m ON m.match_id = s.match_id JOIN players p ON p.player_id = s.player_id
       WHERE s.team_id = ? AND m.comp_season = ? AND s.is_goal
       GROUP BY p.player_id, p.name, p.nickname`,
      [id, comp],
      'goals',
      'goals',
    ),
    assists: await byMetric('assists', 'assists', 'assists'),
    expected_assists: await byMetric('xa', 'expected assists', 'xA'),
    overall_value: await byMetric('vaep', 'VAEP in the season', 'VAEP'),
    tackles_won: await byMetric('tackles_won', 'tackles won', 'tackles'),
  };

  const marks = blockMarks(blocks);
  return {
    title: `Report on ${team}`,
    data: {
      team,
      results: {
        league_position: own(place?.rank, `league position of ${league}`, 'rank'),
        matches: own(s.matches, 'matches', 'matches'),
        points: own(s.pts, 'points', 'points'),
        expected_points: ranked(
          s.xpts,
          s.league_rank_xpts,
          'expected points',
          'points',
          undefined,
          true,
        ),
        points_minus_expected: own(
          s.xpts === null ? null : s.pts - s.xpts,
          'points minus expected points',
          'points',
        ),
        goals_for: own(s.gf, 'goals scored', 'goals'),
        goals_against: own(s.ga, 'goals conceded', 'goals'),
        goal_difference: own(s.gf - s.ga, 'goal difference', 'goals'),
        xg_for: ranked(
          s.xg_for,
          s.league_rank_xg_for,
          'xG created',
          'xG',
          'rank 1 = most created',
          true,
        ),
        xg_against: ranked(
          s.xg_against,
          s.league_rank_xg_against,
          'xG conceded',
          'xG',
          'rank 1 = fewest conceded',
          true,
        ),
      },
      ...(drivers ? { drivers } : {}),
      style: {
        ppda: ranked(
          s.ppda,
          s.league_rank_ppda,
          'PPDA',
          'passes per action',
          'lower = presses more; rank 1 = most intense press',
        ),
        field_tilt: ranked(
          s.field_tilt === null ? null : s.field_tilt * 100,
          s.league_rank_field_tilt,
          'field tilt',
          '%',
          'share of final third passes',
        ),
        directness: ranked(
          s.directness,
          s.league_rank_directness,
          'directness',
          'ratio',
          'rank 1 = most direct',
        ),
        xg_per_shot: ranked(
          s.npxg_per_shot,
          s.league_rank_npxg_per_shot,
          'xG per shot',
          'xG',
          undefined,
          true,
        ),
        high_turnovers: ranked(
          s.matches > 0 ? s.high_turnovers / s.matches : null,
          s.league_rank_high_turnovers,
          'high turnovers per match',
          'per match',
          'ball won close to the opponent goal',
        ),
      },
      formations: formations.map((f) => ({
        formation: formationLabel(f.formation),
        matches: own(f.n, `matches in a ${formationLabel(f.formation)}`, 'matches'),
      })),
      position_strength_best_first: positions.map((r) =>
        onRating(r.position_group)
          ? {
              position: r.position_group,
              rating: figure(
                r.percentile,
                `${team} ${POSITION_LABELS[r.position_group].toLowerCase()} average rating`,
                RATING_UNIT,
                {
                  band: r.percentile === null ? null : STATUS_BANDS[statusOf(r.percentile)],
                },
              ),
            }
          : {
              position: r.position_group,
              percentile: own(
                r.percentile,
                `${r.position_group} strength percentile`,
                'percentile',
              ),
            },
      ),
      set_pieces: Object.fromEntries(
        setPieces.map((r) => [
          r.side,
          {
            shots: own(r.shots, `set piece shots ${SET_PIECE_WORDS[r.side].shots}`, 'shots'),
            goals: own(r.goals, `set piece goals ${SET_PIECE_WORDS[r.side].goals}`, 'goals'),
            xg: own(r.xg, `set piece xG ${SET_PIECE_WORDS[r.side].xg}`, 'xG'),
            league_rank: figure(
              r.rank,
              `${team} set piece xG ${SET_PIECE_WORDS[r.side].xg}, league rank of ${league}`,
              'rank',
              { band: rankBand(r.rank, league) },
            ),
            note: r.side === 'for' ? 'rank 1 = most dangerous' : 'rank 1 = concedes least',
          },
        ]),
      ),
      home_away: Object.fromEntries(
        homeAway.map((r) => {
          const where = r.home ? 'home' : 'away';
          return [where, sums(r, where)];
        }),
      ),
      season_in_blocks: blocks.map((r, i) => ({
        matches: `matches ${r.first}-${r.last}`,
        ...(marks[i]?.length ? { stands_out: marks[i].join('; ') } : {}),
        ...sums(r, `matches ${r.first}-${r.last}`),
      })),
      key_players: keyPlayers,
    },
    entities: entities.all(),
    caveats: [],
  };
}
