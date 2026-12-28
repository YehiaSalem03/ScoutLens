/** The rows of `team_report` as figures, one function per part of the report. */
import { formationLabel, type Band, type RatingGroupId } from '@scoutlens/shared';
import { ratingGroupsOf } from '../../../players/rating-card';
import { POSITION_LABELS, type TeamSeasonRow } from '../../../teams/context';
import { statusOf, type PositionStatus } from '../../../teams/weak-positions';
import { blockMarks } from './block-marks';
import {
  rankBand,
  SET_PIECE_WORDS,
  Entities,
  figure,
  RATING_UNIT,
  shownName,
  type Figure,
} from './figures';
import type {
  BlockRow,
  FormationRow,
  HomeAwayRow,
  LeaderRow,
  PositionRow,
  SetPieceRow,
  SumRow,
} from './team-report.reads';

/** The band word that says what the team page's status says. */
const STATUS_BANDS: Record<PositionStatus, Band> = {
  weak: 'below_average',
  typical: 'average',
  strong: 'good',
};

/** Words the figures of one team in a league of `league` teams. */
export function teamFigures(team: string, league: number) {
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
  return { team, league, own, ranked };
}

export type TeamFigures = ReturnType<typeof teamFigures>;

export function resultsSection(
  { league, own, ranked }: TeamFigures,
  s: TeamSeasonRow,
  place: number | undefined,
) {
  return {
    league_position: own(place, `league position of ${league}`, 'rank'),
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
  };
}

export function styleSection({ ranked }: TeamFigures, s: TeamSeasonRow) {
  return {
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
  };
}

export function formationsSection({ own }: TeamFigures, formations: FormationRow[]) {
  return formations.map((f) => ({
    formation: formationLabel(f.formation),
    matches: own(f.n, `matches in a ${formationLabel(f.formation)}`, 'matches'),
  }));
}

export function positionsSection(
  { team, own }: TeamFigures,
  positions: PositionRow[],
  rated: ReadonlyArray<{ rating_group: RatingGroupId }>,
) {
  return positions.map((r) => {
    const onRating = ratingGroupsOf(r.position_group).some((g) =>
      rated.some((x) => x.rating_group === g),
    );
    return onRating
      ? {
          position: r.position_group,
          rating: figure(
            r.percentile,
            `${team} ${POSITION_LABELS[r.position_group].toLowerCase()} average rating`,
            RATING_UNIT,
            { band: r.percentile === null ? null : STATUS_BANDS[statusOf(r.percentile)] },
          ),
        }
      : {
          position: r.position_group,
          percentile: own(r.percentile, `${r.position_group} strength percentile`, 'percentile'),
        };
  });
}

export function setPiecesSection({ team, league, own }: TeamFigures, setPieces: SetPieceRow[]) {
  return Object.fromEntries(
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
  );
}

function sumFigures({ own }: TeamFigures, r: SumRow, where: string) {
  return {
    points: own(r.pts, `points, ${where}`, 'points'),
    expected_points: own(r.xpts, `expected points, ${where}`, 'points'),
    goals_for: own(r.gf, `goals scored, ${where}`, 'goals'),
    goals_against: own(r.ga, `goals conceded, ${where}`, 'goals'),
    xg_for: own(r.xg_for, `xG created, ${where}`, 'xG'),
    xg_against: own(r.xg_against, `xG conceded, ${where}`, 'xG'),
  };
}

export function homeAwaySection(words: TeamFigures, homeAway: HomeAwayRow[]) {
  return Object.fromEntries(
    homeAway.map((r) => {
      const where = r.home ? 'home' : 'away';
      return [where, sumFigures(words, r, where)];
    }),
  );
}

export function blocksSection(words: TeamFigures, blocks: BlockRow[]) {
  const marks = blockMarks(blocks);
  return blocks.map((r, i) => ({
    matches: `matches ${r.first}-${r.last}`,
    ...(marks[i]?.length ? { stands_out: marks[i].join('; ') } : {}),
    ...sumFigures(words, r, `matches ${r.first}-${r.last}`),
  }));
}

export function leadersSection(entities: Entities, rows: LeaderRow[], label: string, unit: string) {
  return rows.map((r) => {
    const name = entities.player(r.player_id, shownName(r));
    return { name, value: figure(r.value, `${name} ${label}`, unit) };
  });
}
