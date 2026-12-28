/**
 * A route's stops, built on the server from the API, so the demo never names a player or a page that
 * is not there and no figure is typed into its words. A missing optional stop is dropped; without a
 * needed one there is no route.
 */
import { displayName, shortName } from '@scoutlens/shared';
import type { DemoRoute, DemoScript, DemoStop } from '@/components/demo/types';
import {
  fetchMatchMoments,
  fetchPlayerDashboard,
  fetchPlayerHeader,
  fetchSimilar,
} from '@/lib/api';
import { COMP, MOMENTS, PLAYERS } from './cast';

const profile = (id: number) => `/players/${id}?comp=${COMP}`;

/** A metric's percentile row, from whichever of the profile's cards holds it. */
function percentileOf(dashboard: Awaited<ReturnType<typeof fetchPlayerDashboard>>, id: string) {
  for (const card of dashboard.charts) {
    for (const row of card.rows) {
      if (row.metric_id === id && typeof row.percentile === 'number') {
        return { rank: Math.round(row.percentile), pool: String(row.pool_label ?? '') };
      }
    }
  }
  return null;
}

/** The interception that became a goal; null when the match or its replay is not there. */
async function moveStop(): Promise<DemoStop | null> {
  const { match, moment: id } = MOMENTS.interception;
  const moment = (await fetchMatchMoments(match))?.moments.find((m) => m.id === id);
  const winner = moment?.steps[0]?.player;
  const loser = moment?.start.lost_by?.player;
  if (!moment?.player || moment.xg === null || !winner || !loser) return null;
  return {
    id: 'move',
    href: `/matches/${match}/replay?moment=${id}`,
    target: 'moment',
    act: 'press',
    press: 'play-move',
    seconds: 50,
    facts: {
      winner: shortName({ name: winner.name }),
      loser: loser.name,
      scorer: shortName({ name: moment.player.name }),
      seconds: Math.round(moment.seconds),
      xg: Math.round(moment.xg * 100),
    },
    optional: true,
  };
}

async function scout(): Promise<DemoScript | null> {
  const [header, dashboard, similar, move] = await Promise.all([
    fetchPlayerHeader(PLAYERS.kante, COMP),
    fetchPlayerDashboard(PLAYERS.kante, COMP),
    fetchSimilar(PLAYERS.kante, { comp: COMP }),
    moveStop().catch(() => null),
  ]);
  const interceptions = percentileOf(dashboard, 'interceptions');
  const recoveries = percentileOf(dashboard, 'ball_recoveries');
  const pick = similar.results.find((r) => r.player_id === PLAYERS.gueye);
  if (!header || !interceptions || !recoveries || !pick) return null;

  const name = shortName(header);
  const picked = displayName(pick);
  const stops: (DemoStop | null)[] = [
    {
      id: 'target',
      href: profile(header.player_id),
      target: 'player',
      act: 'read',
      seconds: 25,
      facts: {
        name,
        interceptions: interceptions.rank,
        recoveries: recoveries.rank,
        pool: interceptions.pool,
      },
    },
    move,
    {
      id: 'compare',
      href: `/players/${header.player_id}/similar?comp=${COMP}`,
      target: `similar-${pick.player_id}`,
      act: 'press',
      press: `compare-${pick.player_id}`,
      lands: '/compare',
      shows: 'compare',
      seconds: 30,
      facts: { name, pick: picked, similarity: Math.round(pick.score * 100) },
    },
    {
      id: 'desk',
      href: profile(pick.player_id),
      target: 'ask',
      act: 'press',
      press: 'ask-weakest',
      open: 'overview-tab',
      seconds: 35,
      facts: { pick: picked },
    },
    {
      id: 'report',
      href: profile(pick.player_id),
      target: 'report',
      act: 'press',
      press: 'report',
      open: 'report-tab',
      lands: `/players/${pick.player_id}/report`,
      seconds: 25,
      facts: { pick: picked },
    },
  ];
  return { route: 'scout', stops: stops.filter((s): s is DemoStop => s !== null) };
}

/** Null when the route cannot be built from this data, or the API does not answer. */
export async function buildScript(route: DemoRoute): Promise<DemoScript | null> {
  if (route !== 'scout') return null;
  return scout().catch(() => null);
}
