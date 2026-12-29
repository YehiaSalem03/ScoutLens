/**
 * The fan's route: the title season in its best moments, and whether it was skill or luck. Every
 * figure is read from the API, and the route is only offered while the data still has both sides
 * of that argument.
 */
import { shortName } from '@scoutlens/shared';
import type { Card, Dashboard } from '@scoutlens/shared';
import type {
  DemoRun,
  DemoScript,
  DemoSpell,
  DemoStop,
  DemoStriker,
  TeamFigure,
} from '@/components/demo/types';
import {
  fetchMatch,
  fetchMatches,
  fetchMatchMoments,
  fetchMatchStats,
  fetchPlayerDashboard,
  fetchPlayerHeader,
  fetchPlayerSearch,
  fetchTeamDashboard,
  fetchTeamHeader,
  type MatchSummary,
} from '@/lib/api';
import { COMP, LEICESTER, MOMENTS, PLAYERS, SPELLS, STRIKERS } from './cast';
import { matchDay, publicSite, seasonSize, side } from './common';

const overview = `/teams/${LEICESTER}?comp=${COMP}&tab=overview`;
const profile = `/players/${PLAYERS.mahrez}?comp=${COMP}`;
/** The rows of the night at City: how much of the ball, and what each did with it. */
const NIGHT_ROWS: readonly TeamFigure[] = [
  'possession',
  'passes',
  'shots',
  'xg',
  'big',
  'defensive',
];
/** Matches in a spell of the season. */
const SPELL = 5;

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

const played = (m: MatchSummary) => m.home_score !== null && m.away_score !== null;

/** One side's points and goals from a match it played. */
function taken(m: MatchSummary, teamId: number) {
  const home = m.home.team_id === teamId;
  const [scored, conceded] = home ? [m.home_score!, m.away_score!] : [m.away_score!, m.home_score!];
  return { points: scored > conceded ? 3 : scored === conceded ? 1 : 0, scored, conceded };
}

const month = (date: string) =>
  new Intl.DateTimeFormat('en-GB', { month: 'long', timeZone: 'UTC' }).format(new Date(date));

/** Where two sides stood before a day's matches: points, then goal difference, then goals. */
function places(matches: readonly MatchSummary[], day: string, teams: readonly number[]) {
  const table = new Map<number, [number, number, number]>();
  for (const m of matches.filter((x) => played(x) && x.match_date! < day)) {
    for (const id of [m.home.team_id, m.away.team_id]) {
      const { points, scored, conceded } = taken(m, id);
      const [p, d, f] = table.get(id) ?? [0, 0, 0];
      table.set(id, [p + points, d + scored - conceded, f + scored]);
    }
  }
  const order = [...table].sort(([, a], [, b]) => b[0] - a[0] || b[1] - a[1] || b[2] - a[2]);
  const found = teams.map((id) => order.findIndex(([team]) => team === id) + 1);
  return found.every((place) => place > 0) ? found : null;
}

/**
 * The season five matches at a time. Null unless one of the spells on offer beat the others, and
 * no five matches of the season were better.
 */
export function seasonRun(matches: readonly MatchSummary[]): DemoRun | null {
  const ours = matches
    .filter(
      (m) =>
        played(m) &&
        m.match_date !== null &&
        (m.home.team_id === LEICESTER || m.away.team_id === LEICESTER),
    )
    .sort((a, b) => a.match_date!.localeCompare(b.match_date!));
  const spells: DemoSpell[] = [];
  for (let i = 0; i < ours.length; i += SPELL) {
    const five = ours.slice(i, i + SPELL).map((m) => taken(m, LEICESTER));
    spells.push({
      from: i + 1,
      to: i + five.length,
      points: five.reduce((sum, m) => sum + m.points, 0),
      conceded: five.reduce((sum, m) => sum + m.conceded, 0),
    });
  }
  const offered = SPELLS.map((from) => spells.find((s) => s.from === from && s.to === from + 4));
  if (offered.some((s) => !s)) return null;
  const [best, next] = [...(offered as DemoSpell[])].sort((a, b) => b.points - a.points);
  if (best!.points === next!.points) return null;
  if (spells.some((s) => s.points > best!.points)) return null;
  const choices = (offered as DemoSpell[]).map(({ from, to }) => {
    const [first, last] = [ours[from - 1]!.match_date!, ours[to - 1]!.match_date!].map(month);
    return { from, months: first === last ? first! : `${first} to ${last}` };
  });
  return { spells, choices, best: best!.from };
}

/** The words for the spell that turned it: what it brought, and what came before and after. */
function spellFacts(run: DemoRun) {
  const at = run.spells.findIndex((s) => s.from === run.best);
  const best = run.spells[at]!;
  const before = run.spells[at - 1];
  const full = run.spells.filter((s) => s.to - s.from === SPELL - 1);
  const same = full.find(
    (s) => s !== best && s.points === best.points && s.conceded === best.conceded,
  );
  return {
    from: best.from,
    to: best.to,
    points: best.points,
    conceded: best.conceded,
    ...(before && full.every((s) => s.points >= before.points) ? { flat: 1 } : {}),
    ...(same ? { sameFrom: same.from, sameTo: same.to } : {}),
  };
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

  const [record, four, volley, mahrez, night] = await Promise.all([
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
    goal(MOMENTS.mahrezAtCity).catch(() => null),
  ]);
  const stats = night ? await fetchMatchStats(MOMENTS.mahrezAtCity.match).catch(() => null) : null;
  const run = seasonRun(matches);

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
          seconds: 45,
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
  const stood =
    night?.day && night.opponent
      ? places(matches, night.day, [LEICESTER, night.opponent.team_id])
      : null;
  const nightStop: DemoStop | null = night && {
    id: 'night',
    href: night.href,
    ...watch,
    act: 'press',
    tells: true,
    seconds: 30,
    facts: { ...night.facts, ...(stood ? { place: stood[0]!, theirs: stood[1]! } : {}) },
  };

  let city: DemoStop | null = null;
  if (night && stats) {
    const { home, away, homeScore, awayScore, date } = night.facts;
    const left = side(home, stats.teams.home);
    const right = side(away, stats.teams.away);
    const theirs = home === figures.team ? right : left;
    if (left && right && theirs && homeScore !== awayScore) {
      city = {
        id: 'city',
        href: night.href,
        target: 'head-to-head',
        act: 'met',
        seconds: 40,
        teams: { pick: left, target: right },
        rows: NIGHT_ROWS,
        facts: {
          loser: theirs.name,
          share: theirs.figures.possession,
          home,
          away,
          homeScore,
          awayScore,
          date,
        },
        optional: true,
      };
    }
  }

  const stops: (DemoStop | null)[] = [
    vote,
    recordStop,
    fastest,
    volleyStop,
    mahrezStop,
    nightStop,
    city,
    run && {
      id: 'run',
      href: overview,
      target: 'run',
      act: 'spell',
      seconds: 35,
      facts: spellFacts(run),
      optional: true,
    },
    {
      id: 'season-ask',
      href: overview,
      target: 'ask',
      act: 'ask',
      seconds: 30,
      facts: { teamId: LEICESTER },
    },
    {
      id: 'champions',
      href: overview,
      target: 'team-season',
      act: 'finish',
      seconds: 35,
      facts: { ...figures, ...(volleyStop ? { xg: volleyStop.facts['xg']! } : {}) },
    },
  ];
  const site = publicSite();
  return {
    route: 'fan',
    stops: stops.filter((s): s is DemoStop => s !== null),
    ...(four ? { strikers: four.list } : {}),
    ...(run ? { run } : {}),
    ...(season ? { season } : {}),
    ...(site ? { site } : {}),
  };
}
