/**
 * The data behind the home hero's live pitch, built once on the server from the spotlight
 * player's own shot and pass cards and the season's match list. Pure: no React, no fetching.
 * Every figure is summed from the rows that get drawn, so the pitch and the counter agree with the
 * profile page; a goal with no match in the list gets `match: null` rather than a guess.
 */
import { readPasses, readShots, type PassPoint, type ShotPoint } from '@/components/pitch/parse';
import type { MatchSummary } from '@/lib/api';
import { strings } from '@/lib/strings';

type Row = Record<string, unknown>;

/** Most progressive passes the hero draws, highest expected-threat gain first. */
export const HERO_PASS_CAP = 40;

export interface ShotCardMatch {
  matchId: number;
  week: number | null;
  /** Written the way the card shows it, "24 Oct 2015". */
  date: string;
  home: string;
  away: string;
  homeScore: number | null;
  awayScore: number | null;
  /** The side the player did not play for; null when the player's team is unknown. */
  opponent: string | null;
  venue: 'home' | 'away' | null;
}

export interface ShotCard {
  minute: number;
  xg: number | null;
  outcome: string;
  bodyPart: string | null;
  isGoal: boolean;
  match: ShotCardMatch | null;
  /** The goal's key moment on the replay page: only goals with a match and an event index have one. */
  replayHref: string | null;
}

export type HeroShot = ShotPoint & { card: ShotCard };

export interface HeroData {
  /** Non-penalty shots, in minute order. */
  shots: HeroShot[];
  /** Progressive, completed passes: the top by xT gain, then in minute order. */
  passes: PassPoint[];
  goals: number;
  npxg: number;
  label: string;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2015-10-24" or "2015-10-24T15:00:00" to "24 Oct 2015"; anything else is shown as it came. */
export function formatCardDate(raw: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  const month = m ? MONTHS[Number(m[2]) - 1] : undefined;
  return m && month ? `${Number(m[3])} ${month} ${m[1]}` : raw;
}

function cardMatch(m: MatchSummary, teamId: number | null): ShotCardMatch {
  const isHome = teamId !== null && m.home.team_id === teamId;
  const isAway = teamId !== null && m.away.team_id === teamId;
  return {
    matchId: m.match_id,
    week: m.match_week,
    date: formatCardDate(m.match_date),
    home: m.home.name,
    away: m.away.name,
    homeScore: m.home_score,
    awayScore: m.away_score,
    opponent: isHome ? m.away.name : isAway ? m.home.name : null,
    venue: isHome ? 'home' : isAway ? 'away' : null,
  };
}

const byMinute = <T extends { minute: number; id: string }>(a: T, b: T) =>
  a.minute - b.minute || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export function buildHero(input: {
  shots: readonly Row[];
  passes: readonly Row[];
  matches: readonly MatchSummary[];
  teamId: number | null;
  playerName: string;
}): HeroData {
  const matchById = new Map(input.matches.map((m) => [m.match_id, m]));
  const shots: HeroShot[] = readShots(input.shots)
    .filter((s) => !s.penalty)
    .sort(byMinute)
    .map((s) => {
      const isGoal = s.cls === 'goal';
      const found = s.matchId === null ? undefined : matchById.get(s.matchId);
      return {
        ...s,
        card: {
          minute: s.minute,
          xg: s.xg,
          outcome: s.outcome,
          bodyPart: s.bodyPart,
          isGoal,
          match: found ? cardMatch(found, input.teamId) : null,
          replayHref:
            isGoal && s.matchId !== null && s.idx !== null
              ? `/matches/${s.matchId}/replay?moment=${s.idx}`
              : null,
        },
      };
    });
  const passes = readPasses(input.passes)
    .filter((p) => p.progressive && p.complete)
    .sort((a, b) => (b.xt ?? -Infinity) - (a.xt ?? -Infinity) || byMinute(a, b))
    .slice(0, HERO_PASS_CAP)
    .sort(byMinute);
  const goals = shots.filter((s) => s.card.isGoal).length;
  const npxg = shots.reduce((sum, s) => sum + (s.xg ?? 0), 0);
  return {
    shots,
    passes,
    goals,
    npxg,
    label: strings.home.hero.label(shots.length, goals),
  };
}
