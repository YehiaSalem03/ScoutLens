/**
 * The analyst's route: next week's opponent is the champions. Every figure is read from the API,
 * and the route is only offered while the data still says what its words say.
 */
import { shortName } from '@scoutlens/shared';
import type { Card, Dashboard } from '@scoutlens/shared';
import type { DemoFacts, DemoMark, DemoPlan, DemoScript, DemoStop } from '@/components/demo/types';
import {
  fetchCompare,
  fetchMatch,
  fetchMatchMoments,
  fetchMatchStats,
  fetchPlayerHeader,
  fetchPlayerSearch,
  fetchTeamDashboard,
  fetchTeamHeader,
  type TeamHeader,
} from '@/lib/api';
import { COMP, LEICESTER, MARKS, MOMENTS, PLAN_KEYS } from './cast';
import { matchDay, publicSite, seasonSize, side } from './common';

const team = (tab: 'overview' | 'insights') => `/teams/${LEICESTER}?comp=${COMP}&tab=${tab}`;

type Row = Record<string, unknown>;

const card = (dashboard: Dashboard, id: string): Card | undefined =>
  dashboard.charts.find((c) => c.id === id);

/** A figure that has to be there: without it the words round it would be wrong. */
function num(row: Row | undefined, key: string): number {
  const value = row?.[key];
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`No ${key}`);
  return value;
}

const tenth = (value: number) => Math.round(value * 10) / 10;

/** The figures the team's words and plans rest on. Throws when one is missing. */
function teamFigures(header: TeamHeader, dashboard: Dashboard) {
  const points = card(dashboard, 'points_left')?.kpis[0];
  const style = (id: string) => card(dashboard, 'team_style')?.rows.find((r) => r.metric_id === id);
  const groups = card(dashboard, 'weak_positions')?.rows ?? [];
  const lowest = [...groups].sort(
    (a, b) => num(a, 'weighted_percentile') - num(b, 'weighted_percentile'),
  )[0];
  const setPieces = card(dashboard, 'set_pieces');
  const corner = setPieces?.rows.find((r) => r.side === 'against' && r.origin === 'corner');
  const of = num(
    setPieces?.kpis.find((k) => k.id === 'set_pieces_against'),
    'of',
  );
  const figures = {
    team: header.name,
    of,
    points: num(points, 'pts'),
    xpts: Math.round(num(points, 'xpts')),
    xptsRank: num(points, 'rank_xpts'),
    losses: header.glance.losses,
    gf: header.glance.gf,
    ga: header.glance.ga,
    xga: tenth(header.glance.xg_against),
    directness: num(style('directness'), 'rank'),
    tilt: num(style('field_tilt'), 'rank'),
    pressing: num(style('ppda'), 'rank'),
    backs: Math.round(num(lowest, 'weighted_percentile')),
    rank: num(corner, 'rank_xg'),
    lo: num(corner, 'rank_xg_lo'),
    hi: num(corner, 'rank_xg_hi'),
    shots: num(corner, 'shots'),
    goals: num(corner, 'goals'),
    faced: num(corner, 'restarts'),
    // Non-penalty xG, which is what a player's share of the moves is measured against.
    npxg: num(card(dashboard, 'team_style')?.kpis[0], 'total_xg'),
  };
  // What the words say of them: direct, without the ball, weakest at centre-back, poor at corners.
  const said =
    figures.directness <= of / 4 &&
    figures.tilt > of / 2 &&
    figures.pressing > of / 2 &&
    lowest?.position_group === 'CB' &&
    figures.rank > (of * 3) / 4;
  return said ? figures : null;
}

type Figures = NonNullable<ReturnType<typeof teamFigures>>;

/** A player's season total of one metric, whatever position he is ranked in. */
async function total(name: string, playerId: number, metric: string): Promise<number> {
  const page = await fetchPlayerSearch({
    comp: COMP,
    q: name,
    minMinutes: 0,
    sort: metric,
    dir: 'desc',
    page: 1,
    pageSize: 20,
  });
  const row = page.items.find((r) => r.player_id === playerId);
  return num(row?.sort_metric as Row | undefined, 'total');
}

/** The three who can be marked, side by side. */
async function marks(header: TeamHeader, figures: Figures): Promise<DemoMark[]> {
  const [compare, leader] = await Promise.all([
    fetchCompare(
      MARKS.map((m) => m.playerId),
      COMP,
    ),
    fetchPlayerSearch({
      comp: COMP,
      minMinutes: 0,
      sort: 'ball_recoveries',
      dir: 'desc',
      page: 1,
      pageSize: 1,
    }),
  ]);
  const compared = (metric: string, playerId: number): Row | undefined => {
    const values = card(compare, 'metric_table')?.rows.find((r) => r.metric_id === metric)?.values;
    return (values as Row[] | undefined)?.find((v) => v.player_id === playerId);
  };
  const { top_scorer: scorer, top_creator: creator } = header.glance;
  return Promise.all(
    MARKS.map(async ({ key, playerId }) => {
      const player = await fetchPlayerHeader(playerId, COMP);
      if (!player) throw new Error(`No player ${playerId}`);
      const name = shortName(player);
      const [goals, balls, chain] = await Promise.all([
        total(name, playerId, 'np_goals'),
        total(name, playerId, 'ball_recoveries'),
        total(name, playerId, 'xg_chain'),
      ]);
      const claim: DemoMark['claim'] =
        scorer?.player_id === playerId
          ? { kind: 'scorer', value: scorer.value, of: figures.gf }
          : creator?.player_id === playerId
            ? { kind: 'creator', value: creator.value }
            : leader.items[0]?.player_id === playerId
              ? { kind: 'winner', value: balls }
              : undefined;
      return {
        key,
        playerId,
        name,
        figures: {
          goals,
          chances: num(compared('key_passes', playerId), 'total'),
          threat: tenth(num(compared('xt_added', playerId), 'total')),
          balls,
          speed: Math.round(num(compared('speed_on_ball', playerId), 'percentile')),
          share: Math.round((chain / figures.npxg) * 100),
        },
        ...(claim ? { claim } : {}),
      };
    }),
  );
}

/** Vardy's goal from United's own corner: what sending men up for one can cost. */
async function brokeFromCorner(): Promise<DemoFacts> {
  const at = MOMENTS.vardyAgainstUnited;
  const [match, moments] = await Promise.all([fetchMatch(at.match), fetchMatchMoments(at.match)]);
  const moment = moments?.moments.find((m) => m.id === at.moment && m.goal);
  if (!match || !moment?.player) return {};
  const home = match.home.team_id === moment.team_id;
  return {
    breaker: shortName({ name: moment.player.name }),
    breakSeconds: Math.round(moment.seconds),
    breakFrom: home ? match.away.name : match.home.name,
  };
}

function plans(figures: Figures, broke: DemoFacts): DemoPlan[] {
  const { of, tilt, directness, pressing, backs, ga, xga, rank, lo, hi, shots, goals, faced } =
    figures;
  const facts = {
    press: { of, tilt, directness, pressing },
    backs: { backs, ga, xga },
    corners: { of, rank, lo, hi, shots, goals, faced, ...broke },
  };
  return PLAN_KEYS.map(({ key, id }) => ({
    key,
    id,
    facts: facts[id],
    ...(id === 'corners' ? { strongest: true } : {}),
  }));
}

/** A goal of the season to watch; null when the match or its replay is not there. */
async function goalStop(id: 'weapon' | 'proof', seconds: number): Promise<DemoStop | null> {
  const at = id === 'weapon' ? MOMENTS.mahrezAtCity : MOMENTS.welbeck;
  const [match, moments] = await Promise.all([fetchMatch(at.match), fetchMatchMoments(at.match)]);
  const moment = moments?.moments.find((m) => m.id === at.moment && m.goal);
  const scorer = moment?.player;
  const first = moment?.steps[0]?.player;
  if (!match?.replay_enabled || !moment || !scorer || !first) return null;
  const home = match.home.team_id === moment.team_id;
  return {
    id,
    href: `/matches/${at.match}/replay?moment=${at.moment}`,
    target: 'moment',
    act: 'press',
    press: 'play-move',
    keep: 'moment-pitch',
    tells: true,
    seconds,
    facts: {
      scorer: shortName({ name: scorer.name }),
      first: shortName({ name: first.name }),
      opponent: home ? match.away.name : match.home.name,
      home: match.home.name,
      away: match.away.name,
      homeScore: match.home_score ?? 0,
      awayScore: match.away_score ?? 0,
      // The clock counts from nought: 94:29 is in the 95th minute.
      minute: moment.minute + 1,
      date: match.match_date ? matchDay(match.match_date) : '',
      seconds: Math.round(moment.seconds),
      metres: Math.round(moment.metres_gained),
      passes: moment.passes,
    },
    optional: true,
  };
}

/** The match of the proof, team against team; null when it was drawn or lacks a figure. */
async function howStop(proof: DemoStop | null): Promise<DemoStop | null> {
  if (!proof) return null;
  const stats = await fetchMatchStats(MOMENTS.welbeck.match);
  const { home, away, homeScore, awayScore, scorer, minute, date } = proof.facts;
  const left = stats && side(String(home), stats.teams.home);
  const right = stats && side(String(away), stats.teams.away);
  if (!left || !right || homeScore === awayScore) return null;
  const [winner, loser] = Number(homeScore) > Number(awayScore) ? [home!, away!] : [away!, home!];
  return {
    id: 'how',
    href: proof.href,
    target: 'head-to-head',
    act: 'met',
    seconds: 35,
    teams: { pick: left, target: right },
    facts: {
      winner,
      loser,
      scorer: scorer!,
      minute: minute!,
      date: date!,
      home: home!,
      away: away!,
      homeScore: homeScore!,
      awayScore: awayScore!,
    },
    optional: true,
  };
}

export async function analyst(): Promise<DemoScript | null> {
  const [header, dashboard, season] = await Promise.all([
    fetchTeamHeader(LEICESTER, COMP),
    fetchTeamDashboard(LEICESTER, COMP, 'last_5'),
    seasonSize().catch(() => undefined),
  ]);
  const figures = header && teamFigures(header, dashboard);
  if (!header || !figures) return null;
  const [three, weapon, proof, broke] = await Promise.all([
    marks(header, figures),
    goalStop('weapon', 35).catch(() => null),
    goalStop('proof', 25).catch(() => null),
    brokeFromCorner().catch(() => ({})),
  ]);
  const how = await howStop(proof).catch(() => null);

  const facts = { ...figures };
  // Both are all in the card, over the page before them.
  const behind = weapon?.href ?? team('insights');
  const stops: (DemoStop | null)[] = [
    {
      id: 'points',
      href: team('overview'),
      target: 'team-season',
      act: 'guess',
      slider: { min: 20, max: 99, start: Math.min(figures.points, 99), answer: figures.xpts },
      reveals: 'team-headline',
      seconds: 30,
      facts,
    },
    {
      id: 'style',
      href: team('insights'),
      target: 'team-style',
      act: 'read',
      seconds: 25,
      facts,
    },
    weapon,
    { id: 'mark', href: behind, target: 'mark', act: 'mark', seconds: 45, facts },
    { id: 'plan', href: behind, target: 'plan', act: 'plan', seconds: 45, facts },
    {
      id: 'corners',
      href: team('insights'),
      target: 'set-pieces-map',
      act: 'press',
      press: 'corner-filter',
      keep: 'set-piece-against',
      tabs: true,
      tells: true,
      seconds: 30,
      facts,
    },
    proof,
    how,
    {
      id: 'ask',
      href: team('overview'),
      target: 'ask',
      act: 'ask',
      seconds: 30,
      facts: { ...facts, teamId: LEICESTER },
    },
    {
      id: 'gameplan',
      href: team('overview'),
      target: 'team-season',
      act: 'finish',
      seconds: 35,
      facts,
    },
  ];
  const site = publicSite();
  return {
    route: 'analyst',
    stops: stops.filter((s): s is DemoStop => s !== null),
    marks: three,
    plans: plans(figures, broke),
    ...(season ? { season } : {}),
    ...(site ? { site } : {}),
  };
}
