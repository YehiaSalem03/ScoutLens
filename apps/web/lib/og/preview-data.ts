/**
 * What a shared link says about a player, a team or a match: the title and description of the
 * page and the figures its preview image draws. Server only. Each loader returns null when the id
 * is unknown or the API cannot be reached, and the caller then falls back to the site-wide preview.
 *
 * The sentences are the ones the pages show (the shot finding on a profile, the points-against-xPts
 * sentence on a team), so a preview never says anything the page does not.
 */
import type { Card } from '@scoutlens/shared';
import { boardTally } from '@/components/profile/board-hero';
import { resolveCard } from '@/hooks/resolveCard';
import {
  fetchLeagueTable,
  fetchMatch,
  fetchMatchStats,
  fetchPitchCard,
  fetchPlayerDashboard,
  fetchPlayerHeader,
  fetchTeamHeader,
  type LeagueRow,
  type MatchDetail,
  type MatchStats,
  type PlayerHeader,
  type TeamHeader,
} from '@/lib/api';
import { compLabel, displayName, positionLabel } from '@/lib/format';
import { strings } from '@/lib/strings';

const O = strings.og;

export interface PlayerPreview {
  title: string;
  description: string;
  alt: string;
  name: string;
  /** Team, position and age on one line. */
  line: string;
  comp: string;
  finding: string | null;
  radar: { axes: string[]; values: (number | null)[] } | null;
}

/** The radar's axes and percentiles, or null when the card is missing or empty. */
export function readRadar(card: Card | null): PlayerPreview['radar'] {
  if (!card || !card.has_data) return null;
  const series = card.series[0];
  if (!series || !Array.isArray(series.values) || card.labels.length < 3) return null;
  const values = series.values.map((v) => (typeof v === 'number' && Number.isFinite(v) ? v : null));
  return { axes: card.labels, values };
}

export function buildPlayerPreview(
  header: PlayerHeader,
  radarCard: Card | null,
  shotsCard: Card | null,
  highlightsCard: Card | null,
): PlayerPreview {
  const name = displayName(header);
  const position = header.position_group
    ? positionLabel(header.position_group)
    : strings.profile.noPosition;
  const comp = compLabel(header.comp_season, [header]);
  const tally = boardTally(shotsCard);
  // The same choice the profile hero makes: the shot finding, else the highlights sentence.
  const finding = tally
    ? strings.profile.board.finding(tally.goals, tally.npxg)
    : highlightsCard?.has_data
      ? highlightsCard.insight
      : null;
  return {
    title: O.title(name),
    description: O.player.description(name, position, header.team_name, comp, finding),
    alt: O.player.imageAlt(name),
    name,
    line: [header.team_name, position].filter(Boolean).join(', '),
    comp,
    finding,
    radar: readRadar(radarCard),
  };
}

export async function loadPlayerPreview(id: number, comp?: string): Promise<PlayerPreview | null> {
  try {
    const header = await fetchPlayerHeader(id, comp);
    if (!header) return null;
    const [dashboard, shots] = await Promise.all([
      fetchPlayerDashboard(id, header.comp_season).catch(() => null),
      fetchPitchCard(id, 'shots', header.comp_season).catch(() => null),
    ]);
    const pick = (cardId: string): Card | null => {
      const r = dashboard ? resolveCard(dashboard, cardId) : null;
      return r?.state === 'ready' ? r.card : null;
    };
    return buildPlayerPreview(header, pick('radar'), shots, pick('highlights'));
  } catch {
    return null;
  }
}

export interface TeamPreview {
  title: string;
  description: string;
  alt: string;
  name: string;
  comp: string;
  rankLine: string;
  /** Null when the league table has no row for the team. */
  figures: { pts: number; xpts: number } | null;
  sentence: string | null;
}

export function buildTeamPreview(
  header: TeamHeader,
  row: LeagueRow | null,
  teamsInTable: number,
): TeamPreview {
  const comp = compLabel(header.comp_season, [header]);
  const sentence = row
    ? strings.teams.headline.summary(row.pts, row.xpts, row.style_ranks.xpts, teamsInTable)
    : null;
  return {
    title: O.title(header.name),
    description: sentence
      ? `${O.team.description(header.name, comp)} ${sentence}`
      : O.team.description(header.name, comp),
    alt: O.team.imageAlt(header.name),
    name: header.name,
    comp,
    rankLine: strings.teams.rankLine(header.rank, header.teams),
    figures: row ? { pts: row.pts, xpts: row.xpts } : null,
    sentence,
  };
}

export async function loadTeamPreview(id: number, comp?: string): Promise<TeamPreview | null> {
  try {
    const header = await fetchTeamHeader(id, comp);
    if (!header) return null;
    const table = await fetchLeagueTable(header.comp_season).catch(() => null);
    const row = table?.rows.find((r) => r.team_id === id) ?? null;
    return buildTeamPreview(header, row, table?.teams ?? header.teams);
  } catch {
    return null;
  }
}

export interface MatchPreview {
  title: string;
  description: string;
  alt: string;
  home: string;
  away: string;
  /** Null for a match with no recorded score. */
  score: { home: number; away: number } | null;
  xg: { home: number; away: number } | null;
  subtitle: string;
  comp: string;
}

export function buildMatchPreview(match: MatchDetail, stats: MatchStats | null): MatchPreview {
  const home = match.home.name;
  const away = match.away.name;
  const xgHome = stats?.teams.home.xg ?? null;
  const xgAway = stats?.teams.away.xg ?? null;
  const xg = xgHome !== null && xgAway !== null ? { home: xgHome, away: xgAway } : null;
  const hasScore = match.home_score !== null && match.away_score !== null;
  return {
    title: O.title(strings.replay.title(home, away)),
    description: O.match.description(
      home,
      away,
      match.match_date,
      xg ? O.match.xgLine(xg.home, xg.away) : null,
    ),
    alt: O.match.imageAlt(home, away),
    home,
    away,
    score: hasScore ? { home: match.home_score ?? 0, away: match.away_score ?? 0 } : null,
    xg,
    subtitle: strings.replay.subtitle(match.match_date, match.stage, match.match_week),
    comp: compLabel(match.comp_season, [match]),
  };
}

export async function loadMatchPreview(id: number): Promise<MatchPreview | null> {
  try {
    const match = await fetchMatch(id);
    if (!match) return null;
    const stats = await fetchMatchStats(id).catch(() => null);
    return buildMatchPreview(match, stats);
  } catch {
    return null;
  }
}
