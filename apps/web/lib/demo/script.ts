/**
 * A route's stops, built on the server from the API, so the demo never names a player or a page that
 * is not there and no figure is typed into its words. A missing optional stop is dropped; without a
 * needed one there is no route.
 */
import { displayName, ordinal, shortName } from '@scoutlens/shared';
import type { Card } from '@scoutlens/shared';
import type {
  DemoCandidate,
  DemoRoute,
  DemoScript,
  DemoStop,
  Dueller,
} from '@/components/demo/types';
import {
  fetchMatch,
  fetchMatchMoments,
  fetchMatchStats,
  fetchMeta,
  fetchPlayerDashboard,
  fetchPlayerHeader,
  fetchPlayerReport,
  fetchPlayerSearch,
  fetchSimilar,
  type MatchStats,
  type SimilarRow,
} from '@/lib/api';
import { DEFAULT_SORT } from '@/lib/home-params';
import { CANDIDATES, COMP, HOLDING, MEETINGS, MOMENTS, PLAYERS, RUN_UP, SHORTLIST } from './cast';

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

/**
 * The league cut down by three filters. Dropped unless what is left is exactly the man to replace
 * and the three of the pick.
 */
async function shortlistStop(name: string): Promise<DemoStop | null> {
  const { pos, minMinutes, ageMax, percentile } = SHORTLIST;
  const min = SHORTLIST.metrics.map((id) => `${id}:${percentile}`).join(',');
  // Only the counts and who is left are read, so any order does.
  const base = { comp: COMP, sort: DEFAULT_SORT, dir: 'desc', page: 1 } as const;
  const mids = { ...base, pos, minMinutes };
  const young = { ...mids, ageMax };
  const [all, central, under, left] = await Promise.all([
    fetchPlayerSearch({ ...base, minMinutes: 0, pageSize: 1 }),
    fetchPlayerSearch({ ...mids, pageSize: 1 }),
    fetchPlayerSearch({ ...young, pageSize: 1 }),
    fetchPlayerSearch({ ...young, min, pageSize: 20 }),
  ]);
  const wanted: number[] = [PLAYERS.kante, ...CANDIDATES.map((c) => c.playerId)];
  if (left.total !== wanted.length) return null;
  if (!wanted.every((id) => left.items.some((row) => row.player_id === id))) return null;
  return {
    id: 'shortlist',
    href: '',
    target: 'shortlist',
    act: 'shortlist',
    seconds: 35,
    facts: {
      name,
      total: all.total,
      mids: central.total,
      young: under.total,
      left: left.total,
      minutes: minMinutes,
      age: ageMax,
      percentile,
      search: `/?comp=${COMP}&pos=${pos}&minMinutes=${minMinutes}&ageMax=${ageMax}&min=${min}`,
    },
    optional: true,
  };
}

const matchDay = (date: string) =>
  new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(date));

/** One man's figures from the match; null when any of them is missing. */
function dueller(
  stats: MatchStats,
  id: number,
  name: string | number,
  team: string,
): Dueller | null {
  const row = stats.players.find((p) => p.player_id === id);
  if (!row || row.rating === null || row.pass_pct === null) return null;
  return {
    name: String(name),
    team,
    minutes: Math.round(row.minutes),
    figures: {
      rating: row.rating,
      defensive: row.tackles_interceptions,
      headers: row.aerials_won,
      passPct: Math.round(row.pass_pct),
      progressive: row.progressive_passes,
      counterpressures: row.counterpressures,
    },
  };
}

/**
 * The day one of the three played against him; null unless both started, both have their figures
 * and the goal the replay leads up to is there.
 */
async function metStop(id: number, facts: DemoStop['facts']): Promise<DemoStop | null> {
  const meeting = MEETINGS[id];
  if (!meeting) return null;
  const [match, moments, stats] = await Promise.all([
    fetchMatch(meeting.match),
    fetchMatchMoments(meeting.match),
    fetchMatchStats(meeting.match),
  ]);
  if (!match?.replay_enabled || !match.match_date) return null;
  const lineups = [...match.lineups.home, ...match.lineups.away];
  const started = (player: number) => lineups.some((p) => p.player_id === player && p.started);
  if (!started(id) || !started(PLAYERS.kante)) return null;
  if (!moments?.moments.some((m) => m.id === meeting.goal && m.goal)) return null;
  const teamOf = (player: number) =>
    match.lineups.home.some((p) => p.player_id === player) ? match.home.name : match.away.name;
  const side = (player: number, name: string | number) =>
    stats && dueller(stats, player, name, teamOf(player));
  // Surnames: the two stand side by side, on a phone too.
  const pick = side(id, shortName({ name: String(facts['pick']) }));
  const target = side(PLAYERS.kante, facts['name']!);
  if (!pick || !target) return null;
  // The match itself, ready to play from just before a goal, for a visitor who looks around.
  const from = Math.max(1, meeting.goal - RUN_UP);
  return {
    id: 'met',
    href: `/matches/${meeting.match}/replay?follow=${PLAYERS.kante},${id}&speed=5&at=${from}`,
    target: 'head-to-head',
    act: 'met',
    seconds: 35,
    duel: { pick, target },
    facts: {
      ...facts,
      date: matchDay(match.match_date),
      home: match.home.name,
      away: match.away.name,
      homeScore: match.home_score ?? 0,
      awayScore: match.away_score ?? 0,
    },
    optional: true,
  };
}

/** One of the blind pick's three, with the stops that follow choosing him. */
async function candidate(
  key: DemoCandidate['key'],
  row: SimilarRow,
  target: string,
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
  // Whole: how sure the data is does not survive being cut at its first sentence.
  const sure = report?.summary.points.find((p) => p.id === 'certainty')?.text;
  if (!header?.team_name || !rating || !likes || !warns || !sure) return null;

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
  const met = await metStop(id, facts).catch(() => null);
  const stops: (DemoStop | null)[] = [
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
    met,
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
      facts,
    },
  ];
  return {
    key,
    playerId: id,
    name,
    team: header.team_name,
    figures,
    verdict: { likes, warns, sure },
    stops: stops.filter((s): s is DemoStop => s !== null),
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
  const [built, shortlist] = await Promise.all([
    Promise.all(CANDIDATES.map((c, i) => candidate(c.key, rows[i]!, name))),
    shortlistStop(name).catch(() => null),
  ]);
  const candidates = built.filter((c): c is DemoCandidate => c !== null);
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
  const where: DemoStop = {
    id: 'where',
    href: target.href,
    target: 'pitch-maps',
    act: 'press',
    press: 'defensive-tab',
    open: 'pitch-tab',
    keep: 'pitch-maps [role="img"]',
    tabs: true,
    seconds: 20,
    facts: { name },
  };
  // Both are all in the card, over the page before them, which names none of the three.
  const behind = move?.href ?? target.href;
  const pick: DemoStop = {
    id: 'pick',
    href: behind,
    target: 'blind-pick',
    act: 'pick',
    seconds: 40,
    facts: { name },
  };
  const sifting = shortlist && { ...shortlist, href: behind };
  const stops = [target, where, move, sifting, pick, ...candidates[0]!.stops];
  const site = publicSite();
  return {
    route: 'scout',
    stops: stops.filter((s): s is DemoStop => s !== null),
    candidates,
    ...(season ? { season } : {}),
    ...(site ? { site } : {}),
  };
}

/** Null when the route cannot be built from this data, or the API does not answer. */
export async function buildScript(route: DemoRoute): Promise<DemoScript | null> {
  if (route !== 'scout') return null;
  return scout().catch(() => null);
}
