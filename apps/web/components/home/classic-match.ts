import type { MatchSummary } from '@/lib/api';

export interface ClassicMatch {
  id: number;
  home: string;
  away: string;
  score: string;
}

/**
 * A match worth reliving: the one with the most goals, the later date breaking a tie. Only matches
 * with a final score count. Null when the list has none, so Home simply leaves the card out.
 */
export function pickClassicMatch(matches: readonly MatchSummary[]): ClassicMatch | null {
  let best: MatchSummary | null = null;
  let bestGoals = -1;
  for (const m of matches) {
    if (m.home_score === null || m.away_score === null) continue;
    const goals = m.home_score + m.away_score;
    if (
      goals > bestGoals ||
      (goals === bestGoals && best !== null && m.match_date > best.match_date)
    ) {
      best = m;
      bestGoals = goals;
    }
  }
  if (best === null) return null;
  return {
    id: best.match_id,
    home: best.home.name,
    away: best.away.name,
    score: `${best.home_score}-${best.away_score}`,
  };
}
