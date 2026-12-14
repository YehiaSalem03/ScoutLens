/**
 * Compare verdict: a plain-words read of who is better at what, from percentiles alone.
 *
 * Design position: deterministic templates, never model text, so every sentence can be traced
 * to the figures on the metric table. Metrics are grouped into four families (shooting,
 * creation, progression, defending) and each player is scored by the mean percentile of the
 * family's metrics they are ranked on. A percentile is against the player's own position
 * group, so on mixed groups the verdict says it reads "best for his role", not head to head.
 */
import { ordinal, TUNABLES } from '@scoutlens/shared';
import { CardBuilder } from '../cards/card';
import type { CompareCtx, ComparedPlayer } from './compare.cards';

export type Family = 'shooting' | 'creation' | 'progression' | 'defending';

/** Which family each ranked metric belongs to; a metric not listed (goalkeeper actions) is left out. */
export const FAMILY_OF: Readonly<Record<string, Family>> = {
  np_goals: 'shooting',
  np_shots: 'shooting',
  npxg: 'shooting',
  box_touches: 'shooting',
  xa: 'creation',
  key_passes: 'creation',
  progressive_passes: 'progression',
  progressive_carries: 'progression',
  xt_added: 'progression',
  dribbles_completed: 'progression',
  dribble_success_pct: 'progression',
  pass_completion_pct: 'progression',
  tackles_won: 'defending',
  tackle_win_pct: 'defending',
  interceptions: 'defending',
  clearances: 'defending',
  pressures: 'defending',
  dribbled_past: 'defending',
};

const FAMILIES: readonly Family[] = ['shooting', 'creation', 'progression', 'defending'];

const LABEL: Readonly<Record<Family, string>> = {
  shooting: 'Shooting',
  creation: 'Chance creation',
  progression: 'Moving the ball forward',
  defending: 'Defending',
};

/** The need a family answers, completing "pick X if you need ...". */
const NEED: Readonly<Record<Family, string>> = {
  shooting: 'a threat in front of goal',
  creation: 'someone who creates chances for others',
  progression: 'someone who moves the ball forward',
  defending: 'defensive work',
};

export interface PlayerVerdict {
  player_id: number;
  best: string[];
  weakest: string[];
}

export interface Verdict {
  lines: string[];
  per_player: PlayerVerdict[];
}

interface FamilyScore {
  family: Family;
  pct: number;
}

/** Mean percentile per family for one player; a family with no ranked metric is absent. */
export function familyScores(p: ComparedPlayer): FamilyScore[] {
  const out: FamilyScore[] = [];
  for (const family of FAMILIES) {
    const pcts = [...p.metrics.values()]
      .filter((m) => FAMILY_OF[m.metric_id] === family && m.percentile !== null)
      .map((m) => m.percentile as number);
    if (pcts.length > 0) out.push({ family, pct: pcts.reduce((s, v) => s + v, 0) / pcts.length });
  }
  return out;
}

const describe = (s: FamilyScore): string =>
  `${LABEL[s.family]} (${ordinal(Math.round(s.pct))} percentile)`;

export function buildVerdict(players: readonly ComparedPlayer[]): Verdict {
  const scores = players.map((p) => ({ p, scores: familyScores(p) }));
  const per_player: PlayerVerdict[] = scores.map(({ p, scores: s }) => {
    const sorted = [...s].sort((a, b) => b.pct - a.pct);
    const best = sorted.slice(0, 2);
    // The weakest two never repeat a "best" family, so a player with only two families reads sensibly.
    const weakest = sorted
      .filter((x) => !best.includes(x))
      .slice(-2)
      .reverse();
    return { player_id: p.playerId, best: best.map(describe), weakest: weakest.map(describe) };
  });

  // The family's leader needs a clear margin over the runner-up, or nobody "wins" it.
  const margin = TUNABLES.compare.verdictMarginPercentile.value;
  const leads = new Map<number, Family[]>();
  for (const family of FAMILIES) {
    const ranked = scores
      .flatMap(({ p, scores: s }) => {
        const f = s.find((x) => x.family === family);
        return f ? [{ p, pct: f.pct }] : [];
      })
      .sort((a, b) => b.pct - a.pct);
    const [top, next] = ranked;
    if (!top || !next || top.pct - next.pct < margin) continue;
    leads.set(top.p.playerId, [...(leads.get(top.p.playerId) ?? []), family]);
  }

  const lines: string[] = [];
  for (const p of players) {
    const led = leads.get(p.playerId);
    if (led?.length)
      lines.push(`Pick ${p.name} if you need ${led.map((f) => NEED[f]).join(' and ')}.`);
  }
  if (lines.length === 0) {
    lines.push(
      `No clear winner: on shooting, chance creation, moving the ball and defending, no player is more than ${margin} percentile points ahead.`,
    );
  }
  if (new Set(players.map((p) => p.positionGroup)).size > 1) {
    lines.push(
      'These players play different positions, so each is ranked against his own position: read this as who is best for his role.',
    );
  }
  return { lines, per_player };
}

export function buildVerdictCard(ctx: CompareCtx): CardBuilder {
  const verdict = buildVerdict(ctx.players);
  return new CardBuilder({
    id: 'compare_verdict',
    title: 'Who to pick',
    type: 'table',
    subtitle: 'Strengths and weaknesses from percentiles within each position group',
    insight: verdict.lines.join(' '),
    rows: verdict.per_player.map((v) => ({
      ...v,
      name: ctx.players.find((p) => p.playerId === v.player_id)?.name ?? '',
    })),
    emptyReason: verdict.per_player.every((v) => v.best.length === 0)
      ? 'No player has a percentile on a metric family.'
      : null,
    meta: {
      verdict,
      players: ctx.players.map((p) => ({
        player_id: p.playerId,
        name: p.name,
        short_name: p.shortName,
      })),
    },
  });
}
