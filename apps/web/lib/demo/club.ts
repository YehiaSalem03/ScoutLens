/**
 * One club's season on a card, for the fan's own side. Every figure is read from the API, and what
 * it cannot say is left off the card.
 */
import { displayName } from '@scoutlens/shared';
import type { Dashboard } from '@scoutlens/shared';
import {
  fetchHardestGoal,
  fetchLeagueTable,
  fetchPlayerDashboard,
  fetchPlayerSearch,
  fetchTeamHeader,
  type PlayerSearchRow,
  type SearchParams,
} from '@/lib/api';
import { COMP } from './cast';
import { matchDay } from './common';

/** Minutes before a player counts as part of the season; a rating needs as many. */
const MINUTES = 900;

export interface ClubCard {
  teamId: number;
  name: string;
  place: number;
  /** Clubs in the league. */
  of: number;
  points: number;
  /** Points above what the chances were worth; negative when below. */
  over: number;
  /** 1 = furthest above. */
  overRank: number;
  /** Who scored most for the club, and how many. */
  scorer?: { playerId: number; name: string; goals: number };
  /** Only centre-backs and midfielders have a position rating. */
  best?: {
    playerId: number;
    name: string;
    score: number;
    rank: number;
    /** Who the rank is among, such as "30 holding midfielders". */
    pool: string;
  };
  /**
   * The highest speed on the ball among the club's ranked players. A percentile is within the
   * player's own position, which `pool` names.
   */
  quickest?: { playerId: number; name: string; percentile: number; pool: string };
  /** The club's goal from the lowest xG, penalties and own goals aside. */
  goal?: {
    scorer: string;
    opponent: string;
    /** 0 to 1. */
    xg: number;
    date: string;
    /** The replay at that goal; absent when replays are switched off. */
    href?: string;
  };
}

/** The club's outfield players who played enough; the search has no filter by club. */
async function squad(teamId: number): Promise<PlayerSearchRow[]> {
  const params: SearchParams = {
    comp: COMP,
    minMinutes: MINUTES,
    sort: 'minutes',
    dir: 'desc',
    page: 1,
    pageSize: 50,
  };
  const first = await fetchPlayerSearch(params);
  const pages = Math.ceil(first.total / first.page_size);
  const rest = await Promise.all(
    Array.from({ length: Math.max(0, pages - 1) }, (_, i) =>
      fetchPlayerSearch({ ...params, page: i + 2 }),
    ),
  );
  return [first, ...rest]
    .flatMap((page) => page.items)
    .filter((p) => p.team_id === teamId && p.position_group !== 'GK');
}

function rating(dashboard: Dashboard) {
  const kpi = dashboard.charts.find((c) => c.id === 'rating')?.kpis.find((k) => k['is_primary']);
  if (!kpi) return null;
  const score = Number(kpi['score']);
  const rank = Number(kpi['rank']);
  if (!Number.isFinite(score) || !Number.isFinite(rank)) return null;
  return { score: Math.round(score), exact: score, rank, pool: String(kpi['pool_label']) };
}

function speed(dashboard: Dashboard) {
  const row = dashboard.charts.find((c) => c.id === 'speed_on_ball')?.rows[0];
  const percentile = row?.['percentile'];
  if (typeof percentile !== 'number') return null;
  return { percentile, runs: Number(row!['runs']), pool: String(row!['pool_label']) };
}

/** The best rated and the quickest; neither when one of the squad could not be read. */
async function players(teamId: number): Promise<Pick<ClubCard, 'best' | 'quickest'>> {
  const all = await Promise.all(
    (await squad(teamId)).map(async (p) => {
      const dashboard = await fetchPlayerDashboard(p.player_id, COMP);
      const who = { playerId: p.player_id, name: displayName(p) };
      return { who, rating: rating(dashboard), speed: speed(dashboard) };
    }),
  );
  const [best] = all
    .flatMap((p) => (p.rating ? [{ ...p.who, ...p.rating }] : []))
    .sort((a, b) => b.exact - a.exact || a.rank - b.rank);
  const [quickest] = all
    .flatMap((p) => (p.speed ? [{ ...p.who, ...p.speed }] : []))
    .sort((a, b) => b.percentile - a.percentile || b.runs - a.runs);
  return {
    ...(best
      ? {
          best: {
            playerId: best.playerId,
            name: best.name,
            score: best.score,
            rank: best.rank,
            pool: best.pool,
          },
        }
      : {}),
    ...(quickest
      ? {
          quickest: {
            playerId: quickest.playerId,
            name: quickest.name,
            percentile: Math.round(quickest.percentile),
            pool: quickest.pool,
          },
        }
      : {}),
  };
}

async function hardest(teamId: number): Promise<ClubCard['goal']> {
  const goal = await fetchHardestGoal(teamId, COMP);
  if (!goal) return undefined;
  return {
    scorer: goal.player.name,
    opponent: goal.opponent.name,
    xg: goal.xg,
    date: matchDay(goal.match_date),
    ...(goal.replay_enabled
      ? { href: `/matches/${goal.match_id}/replay?moment=${goal.moment_id}` }
      : {}),
  };
}

async function topScorer(teamId: number): Promise<ClubCard['scorer']> {
  const top = (await fetchTeamHeader(teamId, COMP))?.glance.top_scorer;
  return top ? { playerId: top.player_id, name: displayName(top), goals: top.value } : undefined;
}

/** Null when the id is not a club of the league. */
export async function clubCard(teamId: number): Promise<ClubCard | null> {
  const table = await fetchLeagueTable(COMP);
  const row = table?.rows.find((r) => r.team_id === teamId);
  if (!table || !row) return null;
  const [found, scorer, goal] = await Promise.all([
    players(teamId).catch(() => ({})),
    topScorer(teamId).catch(() => undefined),
    hardest(teamId).catch(() => undefined),
  ]);
  const above = (r: typeof row) => r.pts - r.xpts;
  return {
    teamId,
    name: row.name,
    place: row.rank,
    of: table.rows.length,
    points: row.pts,
    over: row.pts - Math.round(row.xpts),
    overRank: 1 + table.rows.filter((r) => above(r) > above(row)).length,
    ...(scorer ? { scorer } : {}),
    ...found,
    ...(goal ? { goal } : {}),
  };
}
