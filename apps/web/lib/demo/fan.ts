/**
 * The fan's route: the title season in its best moments, the race, the season played again, the
 * visitor's own club and whether it was skill or luck. Every figure is read from the API, and the
 * route is only offered while the data still has both sides of that argument.
 */
import { shortName } from '@scoutlens/shared';
import type { Card, Dashboard } from '@scoutlens/shared';
import type { DemoScript, DemoStop, DemoStriker } from '@/components/demo/types';
import {
  fetchMatch,
  fetchMatches,
  fetchMatchMoments,
  fetchMatchOutcomes,
  fetchPlayerDashboard,
  fetchPlayerHeader,
  fetchPlayerSearch,
  fetchTeamDashboard,
  fetchTeamHeader,
  type MatchSummary,
} from '@/lib/api';
import { COMP, LEICESTER, MOMENTS, PLAYERS, STRIKERS } from './cast';
import { matchDay, publicSite, seasonSize } from './common';
import { raceChoices, titleRace } from './race';
import { FIRST_SEED, packSeason, playSeasons } from './seasons';

const overview = `/teams/${LEICESTER}?comp=${COMP}&tab=overview`;
const profile = `/players/${PLAYERS.mahrez}?comp=${COMP}`;

type Row = Record<string, unknown>;

const card = (dashboard: Dashboard, id: string): Card | undefined =>
  dashboard.charts.find((c) => c.id === id);

/** A figure that has to be there: without it the words round it would be wrong. */
function num(row: Row | undefined, key: string): number {
  const value = row?.[key];
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`No ${key}`);
  return value;
}

/** The season's two sides of the argument; null once the data no longer has both. */
function seasonFigures(name: string, dashboard: Dashboard) {
  const points = card(dashboard, 'points_left')?.kpis[0];
  const hero = (id: string) => card(dashboard, 'hero_kpis')?.kpis.find((k) => k.id === id);
  const style = (id: string) => card(dashboard, 'team_style')?.rows.find((r) => r.metric_id === id);
  const saved = card(dashboard, 'gd_bridge')?.rows.find(
    (r) => r.key === 'goalkeeping_and_opposition_finishing',
  );
  const xpts = Math.round(num(points, 'xpts'));
  const figures = {
    team: name,
    points: num(points, 'pts'),
    xpts,
    over: num(points, 'pts') - xpts,
    xptsRank: num(points, 'rank_xpts'),
    of: num(points, 'of'),
    xgRank: num(hero('xg_for'), 'rank'),
    qualityRank: num(hero('npxg_per_shot'), 'rank'),
    directRank: num(style('directness'), 'rank'),
    tilt: num(style('field_tilt'), 'rank'),
    saved: Math.round(num(saved, 'value')),
  };
  // Luck: well beyond what the chances were worth. Skill: among the best at making them.
  const both =
    figures.over >= 10 &&
    figures.xptsRank > 1 &&
    figures.saved > 0 &&
    figures.xgRank <= 3 &&
    figures.qualityRank <= 3 &&
    figures.directRank <= 3;
  return both ? figures : null;
}

/** A goal to watch; null when the match or its replay is not there. */
async function goal(at: { match: number; moment: number }) {
  const [match, moments] = await Promise.all([fetchMatch(at.match), fetchMatchMoments(at.match)]);
  const moment = moments?.moments.find((m) => m.id === at.moment && m.goal);
  const scorer = moment?.player;
  const first = moment?.steps[0]?.player;
  if (!match?.replay_enabled || !moment || !scorer || !first) return null;
  const home = match.home.team_id === moment.team_id;
  return {
    href: `/matches/${at.match}/replay?moment=${at.moment}`,
    xg: moment.xg,
    day: match.match_date,
    opponent: home ? match.away : match.home,
    facts: {
      scorer: shortName({ name: scorer.name }),
      first: shortName({ name: first.name }),
      // Who played the last pass: the move may have begun with somebody else.
      passer: shortName({ name: (moment.steps.at(-2)?.player ?? first).name }),
      opponent: home ? match.away.name : match.home.name,
      home: match.home.name,
      away: match.away.name,
      homeScore: match.home_score ?? 0,
      awayScore: match.away_score ?? 0,
      date: match.match_date ? matchDay(match.match_date) : '',
      seconds: Math.round(moment.seconds),
      metres: Math.round(moment.metres_gained),
      passes: moment.passes,
    },
  };
}

const watch = {
  target: 'moment',
  press: 'play-move',
  keep: 'moment-pitch',
  optional: true,
} as const;

/** Vardy and three others by their speed on the ball; null unless Vardy is the quickest. */
async function strikers() {
  const all = await Promise.all(
    STRIKERS.map(async ({ key, playerId, called }) => {
      const [header, dashboard] = await Promise.all([
        fetchPlayerHeader(playerId, COMP),
        fetchPlayerDashboard(playerId, COMP),
      ]);
      const row = card(dashboard, 'speed_on_ball')?.rows[0];
      if (!header) throw new Error(`No player ${playerId}`);
      const striker: DemoStriker = {
        key,
        playerId,
        name: called,
        percentile: num(row, 'percentile'),
        runs: num(row, 'runs'),
      };
      return { striker, pool: num(row, 'pool_size'), label: String(row?.['pool_label'] ?? '') };
    }),
  );
  const vardy = all.find((s) => s.striker.playerId === PLAYERS.vardy)!;
  // All ranked among the same players, or the four cannot be set side by side.
  const fair = all.every(
    (s) =>
      s.label === vardy.label && (s === vardy || s.striker.percentile < vardy.striker.percentile),
  );
  return fair && vardy.label ? { list: all.map((s) => s.striker), ...vardy } : null;
}

/** The season played once from the fixed seed, or null when a match lacks its chances. */
async function replayed(matches: readonly MatchSummary[]) {
  const seasons = packSeason(await fetchMatchOutcomes(COMP), matches);
  const ours =
    seasons && playSeasons(seasons, FIRST_SEED).clubs.find((c) => c.teamId === LEICESTER);
  return seasons && ours ? { seasons, titles: ours.titles } : null;
}

export async function fan(): Promise<DemoScript | null> {
  const [header, dashboard, matches, season] = await Promise.all([
    fetchTeamHeader(LEICESTER, COMP),
    fetchTeamDashboard(LEICESTER, COMP, 'last_5'),
    fetchMatches(COMP).catch(() => [] as MatchSummary[]),
    seasonSize().catch(() => undefined),
  ]);
  const figures = header && seasonFigures(header.name, dashboard);
  if (!figures) return null;

  const [record, four, volley, mahrez, again] = await Promise.all([
    goal(MOMENTS.vardyAgainstUnited).catch(() => null),
    strikers().catch(() => null),
    goal(MOMENTS.vardyVolley).catch(() => null),
    fetchPlayerSearch({
      comp: COMP,
      q: 'Mahrez',
      minMinutes: 0,
      sort: 'np_goals',
      dir: 'desc',
      page: 1,
      pageSize: 20,
    })
      .then((page) => {
        const row = page.items.find((r) => r.player_id === PLAYERS.mahrez);
        const goals = num(row?.sort_metric as Row | undefined, 'total');
        const npxg = row?.key_metrics.find((k) => k.metric_id === 'npxg')?.total;
        return row && typeof npxg === 'number' ? { name: shortName(row), goals, npxg } : null;
      })
      .catch(() => null),
    replayed(matches).catch(() => null),
  ]);
  const found = titleRace(matches);
  const race = found && raceChoices(found) ? found : null;

  const vote: DemoStop = {
    id: 'vote',
    href: overview,
    target: 'vote',
    act: 'vote',
    seconds: 20,
    facts: { ...figures, real: 'longShot' },
  };
  const recordStop: DemoStop | null = record && {
    id: 'record',
    href: record.href,
    ...watch,
    act: 'press',
    matchday: true,
    seconds: 40,
    facts: { ...record.facts, real: 'vardyRecord' },
  };
  const fastest: DemoStop | null = four && {
    id: 'fastest',
    // All in the card, over the page before it.
    href: record?.href ?? overview,
    target: 'quickest',
    act: 'quick',
    seconds: 30,
    facts: { pool: four.pool, label: four.label },
    optional: true,
  };
  const volleyStop: DemoStop | null =
    volley && volley.xg !== null
      ? {
          id: 'volley',
          href: volley.href,
          ...watch,
          act: 'guess',
          matchday: true,
          seconds: 40,
          facts: {
            ...volley.facts,
            xg: Math.round(volley.xg * 100),
            odds: Math.round(1 / Math.max(volley.xg, 0.01)),
          },
        }
      : null;
  // His goals are only worth a stop while there are far more of them than his chances were worth.
  const mahrezStop: DemoStop | null =
    mahrez && mahrez.goals >= 1.5 * mahrez.npxg
      ? {
          id: 'mahrez',
          href: profile,
          target: 'pitch-maps',
          act: 'press',
          open: 'pitch-tab',
          press: 'pitch-tab',
          keep: 'pitch-maps [role="img"]',
          tabs: true,
          seconds: 30,
          facts: { name: mahrez.name, goals: mahrez.goals, npxg: mahrez.npxg.toFixed(1) },
          optional: true,
        }
      : null;
  /** A stop that is all in the card, over the team's page. */
  const staged = (id: string, target: string, act: DemoStop['act'], seconds: number): DemoStop => ({
    id,
    href: overview,
    target,
    act,
    seconds,
    facts: {},
    optional: true,
  });

  const stops: (DemoStop | null)[] = [
    vote,
    recordStop,
    fastest,
    volleyStop,
    mahrezStop,
    race && staged('race', 'title-race', 'race', 45),
    {
      id: 'season-ask',
      href: overview,
      target: 'ask',
      act: 'ask',
      seconds: 25,
      facts: { teamId: LEICESTER },
    },
    again && staged('seasons', 'seasons', 'seasons', 45),
    again && staged('club', 'club', 'club', 35),
    {
      id: 'champions',
      href: overview,
      target: 'team-season',
      act: 'finish',
      seconds: 35,
      facts: {
        ...figures,
        ...(volleyStop ? { xg: volleyStop.facts['xg']! } : {}),
        ...(race ? { topForGood: race.topForGood } : {}),
        ...(again ? { titles: again.titles } : {}),
      },
    },
  ];
  const site = publicSite();
  return {
    route: 'fan',
    stops: stops.filter((s): s is DemoStop => s !== null),
    ...(four ? { strikers: four.list } : {}),
    ...(race ? { race } : {}),
    ...(again ? { seasons: again.seasons } : {}),
    ...(season ? { season } : {}),
    ...(site ? { site } : {}),
  };
}
