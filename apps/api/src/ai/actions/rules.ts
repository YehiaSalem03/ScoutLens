/**
 * Action rule detectors: pure functions from the team cards to a list of actions.
 *
 * Design position: rules read CARDS ONLY (what the user can see and open), never SQL. That keeps
 * every sentence traceable to a card the evidence link can open, and it means a rule cannot
 * quietly use a figure the page does not show. A missing or empty input card makes its rules
 * stay silent; it never makes them guess. Rules are deterministic text: no model is involved,
 * so the numbers in the sentences are the numbers in the cards. Positive rules are first-class:
 * a page of only warnings reads as a verdict, not an analysis.
 *
 * Card contracts read here (written by the builders in `teams/`):
 * - `points_left`   kpis[0] `{ value: xPts - Pts, pts, xpts }`
 * - `gd_bridge`     rows `{ key, value }` with key `finishing`
 * - `weak_positions` rows `{ position_group, label, weighted_percentile, status }`
 * - `team_style`    kpis `{ id: 'set_piece_xg_share', value: 0..1 }`
 */
import { TUNABLES, type Card } from '@scoutlens/shared';
import {
  actionFingerprint,
  evidenceHash,
  type Action,
  type ActionRuleId,
  type ActionTone,
  type EvidenceItem,
} from './action';

export interface ActionInputs {
  teamId: number;
  compSeason: string;
  cards: Partial<Record<'points_left' | 'gd_bridge' | 'weak_positions' | 'team_style', Card>>;
}

const T = TUNABLES.teamView;

const TONE_ORDER: Record<ActionTone, number> = { risk: 0, opportunity: 1, positive: 2 };

/** One decimal, the precision the cards show; the evidence value is rounded the same way. */
function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function make(
  inputs: ActionInputs,
  rule: ActionRuleId,
  tone: ActionTone,
  parts: { subject?: string; title: string; detail: string; evidence: EvidenceItem[]; cta?: Action['cta'] },
): Action {
  return {
    fingerprint: actionFingerprint(rule, { teamId: inputs.teamId, compSeason: inputs.compSeason }, parts.subject),
    evidence_hash: evidenceHash(parts.evidence),
    rule,
    tone,
    title: parts.title,
    detail: parts.detail,
    evidence: parts.evidence,
    cta: parts.cta ?? null,
  };
}

/** Positions: weak groups ask for scouting, strong groups are called out as assets. */
export function positionActions(inputs: ActionInputs): Action[] {
  const card = inputs.cards.weak_positions;
  if (!card?.has_data) return [];
  const out: Action[] = [];
  for (const row of card.rows) {
    const group = typeof row['position_group'] === 'string' ? row['position_group'] : null;
    const label = typeof row['label'] === 'string' ? row['label'] : group;
    const pct = num(row['weighted_percentile']);
    if (!group || !label || pct === null) continue;
    const evidence: EvidenceItem[] = [
      { card_id: 'weak_positions', label: `${label} weighted percentile`, value: round1(pct), unit: 'percentile' },
    ];
    if (row['status'] === 'weak') {
      const n = T.scoutCandidateCount.value;
      out.push(
        make(inputs, 'weak_position', 'risk', {
          subject: group,
          title: `Scout ${n} ${label} candidates`,
          detail: `${label} is in the bottom third of the competition (${round1(pct)}th percentile on its key metrics).`,
          evidence,
          cta: { kind: 'search', params: { pos: group } },
        }),
      );
    } else if (row['status'] === 'strong') {
      out.push(
        make(inputs, 'strong_position', 'positive', {
          subject: group,
          title: `Protect the ${label} group`,
          detail: `${label} is in the top third of the competition (${round1(pct)}th percentile on its key metrics); losing a starter here costs more than elsewhere.`,
          evidence,
        }),
      );
    }
  }
  return out;
}

/** Finishing: a large surplus is unlikely to repeat; a large shortfall is unlikely to repeat either. */
export function finishingActions(inputs: ActionInputs): Action[] {
  const row = inputs.cards.gd_bridge?.rows.find((r) => r['key'] === 'finishing');
  const goals = num(row?.['value']);
  if (goals === null) return [];
  const limit = T.finishingActionGoals.value;
  const evidence: EvidenceItem[] = [
    { card_id: 'gd_bridge', label: 'Finishing vs xG', value: round1(goals), unit: 'goals' },
  ];
  if (goals >= limit) {
    return [
      make(inputs, 'finishing_regression', 'risk', {
        title: 'Finishing is above what the chances justify',
        detail: `The team scored ${round1(goals)} more non-own goals than its shots were worth. Finishing at this level is unlikely to hold, so do not read the goal tally as the whole story.`,
        evidence,
      }),
    ];
  }
  if (goals <= -limit) {
    return [
      make(inputs, 'finishing_shortfall', 'positive', {
        title: 'Chances are better than the goals show',
        detail: `The team scored ${round1(-goals)} fewer goals than its shots were worth. The chance creation is sound; finishing is the part most likely to recover.`,
        evidence,
      }),
    ];
  }
  return [];
}

/** Points against expectation: the sign decides whether it is a warning or a positive. */
export function pointsActions(inputs: ActionInputs): Action[] {
  const kpi = inputs.cards.points_left?.kpis[0];
  const left = num(kpi?.['value']);
  const pts = num(kpi?.['pts']);
  const xpts = num(kpi?.['xpts']);
  if (left === null || pts === null || xpts === null) return [];
  const limit = T.pointsGapActionPoints.value;
  const evidence: EvidenceItem[] = [
    { card_id: 'points_left', label: 'Points', value: round1(pts), unit: 'points' },
    { card_id: 'points_left', label: 'Expected points', value: round1(xpts), unit: 'points' },
  ];
  if (left <= -limit) {
    return [
      make(inputs, 'points_above_expectation', 'risk', {
        title: 'Results are ahead of the performances',
        detail: `The team collected ${round1(-left)} more points than its chances were worth. Expect some of that to come back.`,
        evidence,
      }),
    ];
  }
  if (left >= limit) {
    return [
      make(inputs, 'points_below_expectation', 'positive', {
        title: 'Results lag the performances',
        detail: `The team collected ${round1(left)} fewer points than its chances were worth. The underlying play is better than the table shows.`,
        evidence,
      }),
    ];
  }
  return [];
}

/** Set-piece reliance: a team that makes a large share of its chances from dead balls is exposed to losing one taker. */
export function setPieceActions(inputs: ActionInputs): Action[] {
  const kpi = inputs.cards.team_style?.kpis.find((k) => k['id'] === 'set_piece_xg_share');
  const share = num(kpi?.['value']);
  if (share === null || share < T.setPieceXgShare.value) return [];
  const pct = Math.round(share * 100);
  return [
    make(inputs, 'set_piece_reliance', 'opportunity', {
      title: 'Chance creation leans on set pieces',
      detail: `${pct}% of the team's non-penalty xG comes from corner and free-kick sequences. A signing who delivers or wins dead balls is worth more here than elsewhere.`,
      evidence: [{ card_id: 'team_style', label: 'Set-piece share of xG', value: pct, unit: '%' }],
      cta: null,
    }),
  ];
}

/**
 * Every rule, risks first, then opportunities, then positives. The cap never squeezes the
 * positives out entirely: one slot is held for them when any fired.
 */
export function detectActions(inputs: ActionInputs): Action[] {
  const all = [
    ...positionActions(inputs),
    ...finishingActions(inputs),
    ...pointsActions(inputs),
    ...setPieceActions(inputs),
  ].sort((a, b) => TONE_ORDER[a.tone] - TONE_ORDER[b.tone]);
  const max = T.maxActions.value;
  const positives = all.filter((a) => a.tone === 'positive');
  const others = all.filter((a) => a.tone !== 'positive');
  const head = others.slice(0, Math.max(0, max - Math.min(1, positives.length)));
  return [...head, ...positives.slice(0, max - head.length)];
}
