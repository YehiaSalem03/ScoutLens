/**
 * A route's stops, built on the server from the API, so the demo never names a player or a page that
 * is not there and no figure is typed into its words. A missing optional stop is dropped; without a
 * needed one there is no route.
 */
import { displayName, ordinal, shortName } from '@scoutlens/shared';
import type { Card } from '@scoutlens/shared';
import type { DemoCandidate, DemoRoute, DemoScript, DemoStop } from '@/components/demo/types';
import {
  fetchMatchMoments,
  fetchMeta,
  fetchPlayerDashboard,
  fetchPlayerHeader,
  fetchPlayerReport,
  fetchSimilar,
  type SimilarRow,
} from '@/lib/api';
import { CANDIDATES, COMP, HOLDING, MOMENTS, PLAYERS } from './cast';

const profile = (id: number) => `/players/${id}?comp=${COMP}`;

/** The site's address when others can open it, so a link to it can be posted. */
export function publicSite(value = process.env['SITE_URL']): string | undefined {
  try {
    const url = new URL(value ?? '');
    const local =
      /^(localhost|127\.|0\.0\.0\.0|\[::1\]|10\.|192\.168\.)|\.(local|localhost|test)$/.test(
        url.hostname,
      );
    return url.protocol === 'https:' && !local ? url.origin : undefined;
  } catch {
    return undefined;
  }
}

/** The holding-midfield rating on a profile: its standing and the percentiles behind it. */
function holding(cards: readonly Card[]) {
  const card = cards.find((c) => c.id === 'rating');
  const summary = card?.kpis.find((k) => k['rating_group'] === HOLDING);
  if (!card || !summary) return null;
  const percentile = (id: string) => {
    const row = card.rows.find((r) => r['rating_group'] === HOLDING && r['metric_id'] === id);
    return typeof row?.['percentile'] === 'number' ? Math.round(row['percentile']) : null;
  };
  const score = Number(summary['score']);
  const rank = Number(summary['rank']);
  const interceptions = percentile('interceptions');
  const recoveries = percentile('ball_recoveries');
  if (!Number.isFinite(score) || !Number.isFinite(rank)) return null;
  if (interceptions === null || recoveries === null) return null;
  return {
    score: Math.round(score),
    rank,
    size: Number(summary['pool_size']),
    pool: String(summary['pool_label'] ?? ''),
    interceptions,
    recoveries,
  };
}

/** The first claim of a report line, without its figures: "Picks up many loose balls." */
function claim(text: string | undefined): string | null {
  const first = text?.split(/ \(|\. |\.$/)[0]?.trim();
  return first ? `${first}.` : null;
}

/** The matches and players of the demo's season. */
async function seasonSize(): Promise<DemoScript['season']> {
  const meta = await fetchMeta();
  const matches = meta.competitions.find((c) => c.comp_season === COMP)?.matches_ingested;
  return matches ? { matches, players: meta.age_coverage.players } : undefined;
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
    act: 'guess',
    press: 'play-move',
    keep: 'moment-pitch',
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

/** One of the blind pick's three, with the stops that follow choosing him. */
async function candidate(
  key: DemoCandidate['key'],
  row: SimilarRow,
  target: string,
  closest: SimilarRow,
): Promise<DemoCandidate | null> {
  const id = row.player_id;
  const [header, dashboard, report] = await Promise.all([
    fetchPlayerHeader(id, COMP),
    fetchPlayerDashboard(id, COMP),
    fetchPlayerReport(id, COMP),
  ]);
  const rating = holding(dashboard.charts);
  const line = (part: string) => claim(report?.summary.points.find((p) => p.id === part)?.text);
  const likes = line('stands_out');
  const warns = line('worry');
  if (!header?.team_name || !rating || !likes || !warns) return null;

  const name = displayName(header);
  const similarity = Math.round(row.score * 100);
  const facts = { name: target, pick: name, team: header.team_name, similarity, playerId: id };
  const figures = [
    { label: `Like ${target}`, value: `${similarity}%` },
    { label: 'Rating', value: String(rating.score) },
    { label: 'Rank', value: `${ordinal(rating.rank)} of ${rating.size}` },
    { label: 'Intercepts', value: ordinal(rating.interceptions) },
    { label: 'Recoveries', value: ordinal(rating.recoveries) },
    { label: 'Minutes', value: Math.round(header.minutes).toLocaleString('en-GB') },
  ];
  const stops: DemoStop[] = [
    {
      id: 'compare',
      href: `/players/${PLAYERS.kante}/similar?comp=${COMP}`,
      target: `similar-${id}`,
      act: 'press',
      press: `compare-${id}`,
      lands: '/compare',
      shows: 'compare',
      seconds: 30,
      facts,
    },
    {
      id: 'desk',
      href: profile(id),
      target: 'ask',
      act: 'press',
      press: 'ask-weakest',
      open: 'overview-tab',
      keep: 'ask-answer',
      seconds: 35,
      facts,
    },
    {
      id: 'report',
      href: profile(id),
      target: 'report',
      act: 'press',
      press: 'report',
      open: 'report-tab',
      lands: `/players/${id}/report`,
      shows: 'report-sheet',
      seconds: 25,
      facts,
    },
    {
      id: 'finish',
      href: profile(id),
      target: 'player',
      act: 'finish',
      seconds: 35,
      // Full time tells what happened to the closest match, whoever was picked.
      facts: id === closest.player_id ? facts : { ...facts, closest: displayName(closest) },
    },
  ];
  return {
    key,
    playerId: id,
    name,
    team: header.team_name,
    figures,
    verdict: { likes, warns },
    stops,
  };
}

async function scout(): Promise<DemoScript | null> {
  const [header, dashboard, similar, move, season] = await Promise.all([
    fetchPlayerHeader(PLAYERS.kante, COMP),
    fetchPlayerDashboard(PLAYERS.kante, COMP),
    fetchSimilar(PLAYERS.kante, { comp: COMP }),
    moveStop().catch(() => null),
    seasonSize().catch(() => undefined),
  ]);
  const rating = holding(dashboard.charts);
  if (!header || !rating) return null;
  const name = shortName(header);
  const rows = CANDIDATES.map((c) => similar.results.find((r) => r.player_id === c.playerId));
  if (rows.some((row) => !row)) return null;
  const closest = rows.reduce((best, row) => (row!.score > best!.score ? row : best))!;
  const candidates = (
    await Promise.all(CANDIDATES.map((c, i) => candidate(c.key, rows[i]!, name, closest)))
  ).filter((c): c is DemoCandidate => c !== null);
  if (candidates.length !== CANDIDATES.length) return null;

  const target: DemoStop = {
    id: 'target',
    href: profile(header.player_id),
    target: 'rating-stats',
    act: 'read',
    open: 'overview-tab',
    seconds: 25,
    facts: {
      name,
      interceptions: rating.interceptions,
      recoveries: rating.recoveries,
      pool: rating.pool,
      real: 'kanteToChelsea',
    },
  };
  const pick: DemoStop = {
    id: 'pick',
    // Over the page before it, which names none of the three.
    href: move?.href ?? target.href,
    target: 'blind-pick',
    act: 'pick',
    seconds: 40,
    facts: { name },
  };
  const stops = [target, move, pick, ...candidates[0]!.stops];
  const site = publicSite();
  return {
    route: 'scout',
    stops: stops.filter((s): s is DemoStop => s !== null),
    ...(season ? { season } : {}),
    candidates,
    ...(site ? { site } : {}),
  };
}

/** Null when the route cannot be built from this data, or the API does not answer. */
export async function buildScript(route: DemoRoute): Promise<DemoScript | null> {
  if (route !== 'scout') return null;
  return scout().catch(() => null);
}
