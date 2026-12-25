/**
 * A team's matches, or one match, for `find_matches`.
 *
 * Design position: the totals are always added up from the rows returned, so a total can never
 * describe different matches from the ones listed. Who scored and who stood out is read only for
 * one or two matches, which keeps a longer list short.
 */
import type { Db, SqlValue } from '../../../data/duckdb.service';
import { ToolInputError } from '../tools/types';
import { Entities, figure, shownName, type DataOutcome } from './figures';
import { findTeam } from './resolve';

export const MATCHES_DEFAULT_LAST = 5;
export const MATCHES_MAX_LAST = 10;
const DETAILED_UP_TO = 2;
const BEST_SHOWN = 4;

export interface FindMatchesArgs {
  match_id?: number | undefined;
  team?: string | undefined;
  opponent?: string | undefined;
  last_n?: number | undefined;
  comp?: string | undefined;
}

interface Row {
  match_id: number;
  date: string;
  home: boolean;
  opp_id: number;
  opponent: string;
  gf: number;
  ga: number;
  own_goals_for: number;
  xg_for: number | null;
  xg_against: number | null;
  pts: number;
}

export async function findMatches(db: Db, args: FindMatchesArgs): Promise<DataOutcome> {
  let comp = args.comp;
  let teamId: number;
  let teamName: string;

  if (args.match_id !== undefined) {
    const [match] = await db.all<{
      comp_season: string;
      home_id: number;
      away_id: number;
      home: string;
      away: string;
    }>(
      `SELECT m.comp_season, m.home_team_id::INTEGER AS home_id, m.away_team_id::INTEGER AS away_id,
              h.name AS home, a.name AS away
       FROM matches m
       JOIN teams h ON h.team_id = m.home_team_id AND h.comp_season = m.comp_season
       JOIN teams a ON a.team_id = m.away_team_id AND a.comp_season = m.comp_season
       WHERE m.match_id = ?`,
      [args.match_id],
    );
    if (!match) throw new ToolInputError('No match with that id.');
    comp = match.comp_season;
    teamId = match.home_id;
    teamName = match.home;
    if (args.team) {
      const found = await findTeam(db, args.team, comp);
      if ('ambiguous' in found) return found.ambiguous;
      if (found.team.team_id !== match.home_id && found.team.team_id !== match.away_id)
        throw new ToolInputError(`${found.team.name} did not play in that match.`);
      teamId = found.team.team_id;
      teamName = found.team.name;
    }
  } else {
    if (!args.team) throw new ToolInputError('Give a match_id or a team.');
    const found = await findTeam(db, args.team, comp);
    if ('ambiguous' in found) return found.ambiguous;
    teamId = found.team.team_id;
    teamName = found.team.name;
    comp = found.team.comp_season;
  }

  let opponent: { id: number; name: string } | undefined;
  if (args.opponent && args.match_id === undefined) {
    const found = await findTeam(db, args.opponent, comp);
    if ('ambiguous' in found) return found.ambiguous;
    opponent = { id: found.team.team_id, name: found.team.name };
  }

  const where = ['tm.team_id = ?', 'm.comp_season = ?'];
  const params: SqlValue[] = [teamId, comp];
  if (args.match_id !== undefined) {
    where.push('tm.match_id = ?');
    params.push(args.match_id);
  }
  if (opponent) {
    where.push('tm.opp_id = ?');
    params.push(opponent.id);
  }
  let rows = await db.all<Row>(
    `SELECT tm.match_id::INTEGER AS match_id, strftime(m.match_date, '%-d %B %Y') AS date,
            (m.home_team_id = tm.team_id) AS home, tm.opp_id::INTEGER AS opp_id,
            o.name AS opponent, tm.gf::INTEGER AS gf, tm.ga::INTEGER AS ga,
            tm.own_goals_for::INTEGER AS own_goals_for, tm.xg_for, tm.xg_against,
            tm.pts::INTEGER AS pts
     FROM team_match tm
     JOIN matches m ON m.match_id = tm.match_id
     JOIN teams o ON o.team_id = tm.opp_id AND o.comp_season = m.comp_season
     WHERE ${where.join(' AND ')}
     ORDER BY m.match_date, tm.match_id`,
    params,
  );
  if (args.match_id === undefined && (args.last_n !== undefined || !opponent))
    rows = rows.slice(-Math.min(args.last_n ?? MATCHES_DEFAULT_LAST, MATCHES_MAX_LAST));
  if (rows.length === 0) throw new ToolInputError('No such match in the data.');

  const entities = new Entities();
  const team = entities.team(teamId, teamName) as string;
  const matches: Record<string, unknown>[] = [];
  for (const r of rows) {
    const other = entities.team(r.opp_id, r.opponent) as string;
    const against = `${team} against ${other} on ${r.date}`;
    matches.push({
      match_id: r.match_id,
      date: r.date,
      venue: r.home ? 'home' : 'away',
      opponent: other,
      goals_for: figure(r.gf, `goals scored, ${against}`, 'goals'),
      goals_against: figure(r.ga, `goals conceded, ${against}`, 'goals'),
      xg_for: figure(r.xg_for, `xG created, ${against}`, 'xG'),
      xg_against: figure(r.xg_against, `xG conceded, ${against}`, 'xG'),
      points: figure(r.pts, `points, ${against}`, 'points'),
      ...(rows.length <= DETAILED_UP_TO
        ? await matchDetail(db, r, teamId, team, entities, against)
        : {}),
    });
  }

  const sum = (pick: (r: Row) => number | null): number | null =>
    rows.some((r) => pick(r) === null) ? null : rows.reduce((t, r) => t + (pick(r) as number), 0);
  const total = (value: number | null, label: string, unit: string) =>
    figure(value, `${team} ${label} in the matches listed`, unit);
  return {
    title: `${rows.length} ${rows.length === 1 ? 'match' : 'matches'} of ${team}${opponent ? ` against ${opponent.name}` : ''}`,
    data: {
      team,
      totals: {
        // Matches between two teams are matches of both.
        matches: figure(
          rows.length,
          `${team}${opponent ? ` and ${opponent.name}` : ''} matches in the matches listed`,
          'matches',
        ),
        wins: total(rows.filter((r) => r.gf > r.ga).length, 'wins', 'wins'),
        draws: total(rows.filter((r) => r.gf === r.ga).length, 'draws', 'draws'),
        losses: total(rows.filter((r) => r.gf < r.ga).length, 'losses', 'losses'),
        points: total(
          sum((r) => r.pts),
          'points',
          'points',
        ),
        goals_for: total(
          sum((r) => r.gf),
          'goals scored',
          'goals',
        ),
        goals_against: total(
          sum((r) => r.ga),
          'goals conceded',
          'goals',
        ),
        xg_for: total(
          sum((r) => r.xg_for),
          'xG created',
          'xG',
        ),
        xg_against: total(
          sum((r) => r.xg_against),
          'xG conceded',
          'xG',
        ),
      },
      matches,
    },
    entities: entities.all(),
    caveats: [],
  };
}

async function matchDetail(
  db: Db,
  r: Row,
  teamId: number,
  team: string,
  entities: Entities,
  against: string,
): Promise<Record<string, unknown>> {
  const sideName = (id: number) => (id === teamId ? team : r.opponent);
  const scorers = await db.all<{
    player_id: number;
    name: string;
    nickname: string | null;
    team_id: number;
    minute: number;
    xg: number | null;
  }>(
    `SELECT p.player_id::INTEGER AS player_id, p.name, p.nickname, s.team_id::INTEGER AS team_id,
            s.minute::INTEGER AS minute, s.xg
     FROM shots s
     JOIN players p ON p.player_id = s.player_id
     LEFT JOIN events e ON e.event_id = s.event_id
     WHERE s.match_id = ? AND s.is_goal AND coalesce(e.period, 1) <= 4
     ORDER BY s.minute, s.event_id`,
    [r.match_id],
  );
  const best = await db.all<{
    player_id: number;
    name: string;
    nickname: string | null;
    team_id: number;
    value: number;
  }>(
    `SELECT p.player_id::INTEGER AS player_id, p.name, p.nickname, a.team_id::INTEGER AS team_id,
            sum(a.vaep)::DOUBLE AS value
     FROM action_value a JOIN players p ON p.player_id = a.player_id
     WHERE a.match_id = ?
     GROUP BY p.player_id, p.name, p.nickname, a.team_id
     ORDER BY value DESC, p.name LIMIT ${BEST_SHOWN}`,
    [r.match_id],
  );
  return {
    scorers: scorers.map((g) => {
      const name = entities.player(g.player_id, shownName(g));
      return {
        name,
        team: sideName(g.team_id),
        minute: figure(g.minute, `minute of the ${name} goal, ${against}`, 'minute'),
        chance_xg: figure(g.xg, `xG of the ${name} goal, ${against}`, 'xG'),
      };
    }),
    ...(r.own_goals_for > 0
      ? {
          own_goals_for: figure(r.own_goals_for, `own goals for ${team}, ${against}`, 'goals'),
        }
      : {}),
    best_by_vaep: best.map((b) => {
      const name = entities.player(b.player_id, shownName(b));
      return {
        name,
        team: sideName(b.team_id),
        goals: figure(
          scorers.filter((g) => g.player_id === b.player_id).length,
          `${name} goals, ${against}`,
          'goals',
        ),
        vaep: figure(b.value, `${name} VAEP, ${against}`, 'VAEP'),
      };
    }),
  };
}
