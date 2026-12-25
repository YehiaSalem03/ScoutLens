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
 * - `gd_bridge`     also the row with key `xg_difference`
 * - `weak_positions` rows `{ position_group, label, weighted_percentile, minutes, status, targets? }`
 * - `team_style`    kpis `{ id: 'set_piece_xg_share', value: 0..1, set_piece_xg, total_xg }`
 *
 * Each action also carries two plain-language fields: `explain` (what the finding means) and
 * `next` (what to look at next); they use no jargon, so a reader needs no glossary for them.
 *
 * Each action carries an `impact` in the rule's own unit, used only to order actions of the same
 * tone, and a deterministic `why`. An action needs at least `TUNABLES.actions.minEvidence`
 * figures from different metrics; a rule that can find only one stays silent rather than
 * recommend on a single signal.
 *
 * Impact units:
 * - position: (percentile cut - weighted percentile) x the group's share of ranked minutes
 *   (weak), or the same distance past the strong cut (strong); percentile points
 * - finishing: |goals - xG|, in goals
 * - points: |xPts - Pts|, the points at stake
 * - set piece: set-piece xG above what the reliance cut allows, in xG
 */
import { ordinal, TUNABLES, type Card } from '@scoutlens/shared';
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
const A = TUNABLES.actions;

const TONE_ORDER: Record<ActionTone, number> = { risk: 0, opportunity: 1, positive: 2 };

/** One decimal, the precision the cards show; the evidence value is rounded the same way. */
function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** Two decimals: enough to order actions, short enough to read in a test. */
function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Builds an action, or null when it has fewer than `minEvidence` figures from distinct metrics.
 * `extra` evidence (suggested targets) is shown but not hashed: a target list that reshuffles
 * must not make a handled action look new.
 */
function make(
  inputs: ActionInputs,
  rule: ActionRuleId,
  tone: ActionTone,
  parts: {
    subject?: string;
    title: string;
    detail: string;
    why: string;
    explain: string;
    next: string;
    impact: number;
    evidence: EvidenceItem[];
    extra?: EvidenceItem[];
    cta?: Action['cta'];
  },
): Action | null {
  const all = [...parts.evidence, ...(parts.extra ?? [])];
  if (new Set(all.map((e) => e.label)).size < A.minEvidence.value) return null;
  return {
    fingerprint: actionFingerprint(
      rule,
      { teamId: inputs.teamId, compSeason: inputs.compSeason },
      parts.subject,
    ),
    evidence_hash: evidenceHash(parts.evidence),
    rule,
    tone,
    title: parts.title,
    detail: parts.detail,
    impact: round2(Math.max(0, parts.impact)),
    why: parts.why,
    explain: parts.explain,
    next: parts.next,
    evidence: all,
    cta: parts.cta ?? null,
  };
}

const present = (a: Action | null): a is Action => a !== null;

/** Suggested targets a weak-position row carries, read defensively (the card owns the shape). */
function targetEvidence(row: Record<string, unknown>): EvidenceItem[] {
  const targets = Array.isArray(row['targets'])
    ? (row['targets'] as Record<string, unknown>[])
    : [];
  return targets.flatMap((t) => {
    const name = typeof t['name'] === 'string' ? t['name'] : null;
    const pct = num(t['weighted_percentile']);
    if (!name || pct === null) return [];
    const team = typeof t['team'] === 'string' && t['team'] ? ` (${t['team']})` : '';
    const kind = t['type_label'] ?? t['pool_note'];
    const type = typeof kind === 'string' ? `, ${kind.toLowerCase()}` : '';
    return [
      {
        card_id: 'weak_positions',
        label: `Target: ${name}${team}${type}`,
        value: round1(pct),
        unit: t['rating_group'] ? RATING_UNIT : 'percentile',
      },
    ];
  });
}

/** A position rating is a score, not a place in the league, so it is never worded as a percentile. */
const RATING_UNIT = 'rating out of 100';

/** Positions: weak groups ask for scouting, strong groups are called out as assets. */
export function positionActions(inputs: ActionInputs): Action[] {
  const card = inputs.cards.weak_positions;
  if (!card?.has_data) return [];
  const totalMinutes = card.rows.reduce((sum, r) => sum + (num(r['minutes']) ?? 0), 0);
  const out: (Action | null)[] = [];
  for (const row of card.rows) {
    const group = typeof row['position_group'] === 'string' ? row['position_group'] : null;
    const label = typeof row['label'] === 'string' ? row['label'] : group;
    const pct = num(row['weighted_percentile']);
    const minutes = num(row['minutes']);
    if (
      !group ||
      !label ||
      pct === null ||
      minutes === null ||
      minutes < A.minPositionMinutes.value
    )
      continue;
    const share = totalMinutes > 0 ? minutes / totalMinutes : 0;
    const sharePct = Math.round(share * 100);
    const rated = row['basis'] === 'rating';
    const standing = rated
      ? `an average rating of ${Math.round(pct)} out of 100`
      : `${ordinal(Math.round(pct))} percentile on its key metrics`;
    const points = rated ? 'rating points' : 'percentile points';
    const evidence: EvidenceItem[] = [
      {
        card_id: 'weak_positions',
        label: rated ? `${label} average rating` : `${label} weighted percentile`,
        value: round1(pct),
        unit: rated ? RATING_UNIT : 'percentile',
      },
      {
        card_id: 'weak_positions',
        label: `${label} minutes of ranked players`,
        value: Math.round(minutes),
        unit: 'minutes',
      },
    ];
    if (row['status'] === 'weak') {
      const n = T.scoutCandidateCount.value;
      const gap = T.weakPositionPercentile.value - pct;
      out.push(
        make(inputs, 'weak_position', 'risk', {
          subject: group,
          title: `Scout ${n} ${label} candidates`,
          detail: `${label} ${rated ? 'is rated weak' : 'is in the bottom third of the competition'}: ${standing}, from ${Math.round(minutes)} minutes of ranked players.`,
          why: `${label} sits ${round1(gap)} ${points} under the weak cut of ${T.weakPositionPercentile.value} and holds ${sharePct}% of the squad's ranked minutes, so an upgrade here reaches the most playing time.`,
          explain: `The players who cover ${label.toLowerCase()} are doing worse than most players in the same job elsewhere in the league. It is the area where the team is weakest.`,
          next: `Open the suggested players below and compare them with the current ${label.toLowerCase()} group, or run the search for this position.`,
          impact: gap * share,
          evidence,
          extra: targetEvidence(row),
          cta: { kind: 'search', params: { pos: group } },
        }),
      );
    } else if (row['status'] === 'strong') {
      const gap = pct - T.strongPositionPercentile.value;
      out.push(
        make(inputs, 'strong_position', 'positive', {
          subject: group,
          title: `Protect the ${label} group`,
          detail: `${label} ${rated ? 'is rated strong' : 'is in the top third of the competition'}: ${standing}, from ${Math.round(minutes)} minutes of ranked players. Losing a starter here costs more than elsewhere.`,
          why: `${label} sits ${round1(gap)} ${points} over the strong cut of ${T.strongPositionPercentile.value} and holds ${sharePct}% of the squad's ranked minutes, so a departure here would be felt.`,
          explain: `The players who cover ${label.toLowerCase()} are doing better than most players in the same job elsewhere in the league. It is one of the team's strengths.`,
          next: `Check the contracts and ages of the main ${label.toLowerCase()} players, and who could step in if one left.`,
          impact: gap * share,
          evidence,
        }),
      );
    }
  }
  return out.filter(present);
}

/** Finishing: a large surplus is unlikely to repeat; a large shortfall is unlikely to repeat either. */
export function finishingActions(inputs: ActionInputs): Action[] {
  const rows = inputs.cards.gd_bridge?.rows ?? [];
  const goals = num(rows.find((r) => r['key'] === 'finishing')?.['value']);
  const xgDifference = num(rows.find((r) => r['key'] === 'xg_difference')?.['value']);
  if (goals === null || xgDifference === null) return [];
  const limit = T.finishingActionGoals.value;
  const evidence: EvidenceItem[] = [
    { card_id: 'gd_bridge', label: 'Finishing vs xG', value: round1(goals), unit: 'goals' },
    { card_id: 'gd_bridge', label: 'xG difference', value: round1(xgDifference), unit: 'goals' },
  ];
  const impact = Math.abs(goals);
  if (goals >= limit) {
    return [
      make(inputs, 'finishing_regression', 'risk', {
        title: 'Finishing is above what the chances justify',
        detail: `The team scored ${round1(goals)} more non-own goals than its shots were worth. Finishing at this level is unlikely to hold, so do not read the goal tally as the whole story.`,
        why: `${round1(goals)} goals of the goal difference come from finishing rather than chance quality (xG difference ${round1(xgDifference)}), and finishing tends to fall back.`,
        explain: `The team has scored more goals than the quality of its chances would normally give. Hot streaks like this usually cool off.`,
        next: `Look at which players are scoring above their chances, and whether the team is creating enough good chances to keep winning without that run.`,
        impact,
        evidence,
      }),
    ].filter(present);
  }
  if (goals <= -limit) {
    return [
      make(inputs, 'finishing_shortfall', 'positive', {
        title: 'Chances are better than the goals show',
        detail: `The team scored ${round1(-goals)} fewer goals than its shots were worth. The chance creation is sound; finishing is the part most likely to recover.`,
        why: `Finishing cost ${round1(-goals)} goals against an xG difference of ${round1(xgDifference)}, so the shortfall is in the last action, not in the chances.`,
        explain: `The team has scored fewer goals than the quality of its chances would normally give. That is often bad luck, and it tends to even out.`,
        next: `Look at which shooters are underperforming their chances, and whether the misses come from a few players or from shot quality across the squad.`,
        impact,
        evidence,
      }),
    ].filter(present);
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
        why: `${round1(pts)} points against ${round1(xpts)} expected: ${round1(-left)} points rest on results the chances did not earn.`,
        explain: `The team has won more points than its play deserved: it has been winning close games or scoring from few chances. That is hard to keep up.`,
        next: `Look at the match-by-match points chart for games won despite weaker chances, and check how much of the results came from one-goal margins.`,
        impact: Math.abs(left),
        evidence,
      }),
    ].filter(present);
  }
  if (left >= limit) {
    return [
      make(inputs, 'points_below_expectation', 'positive', {
        title: 'Results lag the performances',
        detail: `The team collected ${round1(left)} fewer points than its chances were worth. The underlying play is better than the table shows.`,
        why: `${round1(pts)} points against ${round1(xpts)} expected: ${round1(left)} points the chances were worth did not arrive.`,
        explain: `The team has won fewer points than its play deserved: it has created good chances but not turned them into results. That often improves with time.`,
        next: `Look at the match-by-match points chart for games where the team created more than the opponent but still lost points, and at what went wrong in those.`,
        impact: Math.abs(left),
        evidence,
      }),
    ].filter(present);
  }
  return [];
}

/** Set-piece reliance: a team that makes a large share of its chances from dead balls is exposed to losing one taker. */
export function setPieceActions(inputs: ActionInputs): Action[] {
  const kpi = inputs.cards.team_style?.kpis.find((k) => k['id'] === 'set_piece_xg_share');
  const share = num(kpi?.['value']);
  const setPieceXg = num(kpi?.['set_piece_xg']);
  const totalXg = num(kpi?.['total_xg']);
  if (share === null || setPieceXg === null || totalXg === null) return [];
  if (share < T.setPieceXgShare.value || totalXg < A.minTotalXg.value) return [];
  const pct = Math.round(share * 100);
  return [
    make(inputs, 'set_piece_reliance', 'opportunity', {
      title: 'Chance creation leans on set pieces',
      detail: `${pct}% of the team's non-penalty xG comes from corner and free-kick sequences. A signing who delivers or wins dead balls is worth more here than elsewhere.`,
      why: `${round1(setPieceXg)} of ${round1(totalXg)} non-penalty xG comes from dead balls, ${round1(setPieceXg - T.setPieceXgShare.value * totalXg)} above the ${Math.round(T.setPieceXgShare.value * 100)}% reliance cut.`,
      explain: `A big share of the team's good chances comes from corners and free kicks rather than open play. If the player who takes them leaves or gets hurt, that source dries up.`,
      next: `Find out who takes and who scores from set pieces, and look at how many open-play chances the team makes without them.`,
      impact: setPieceXg - T.setPieceXgShare.value * totalXg,
      evidence: [
        { card_id: 'team_style', label: 'Set-piece share of xG', value: pct, unit: '%' },
        { card_id: 'team_style', label: 'Set-piece xG', value: round1(setPieceXg), unit: 'xG' },
      ],
      cta: null,
    }),
  ].filter(present);
}

/**
 * Every rule, risks first, then opportunities, then positives; within a tone the larger impact
 * first. The cap never squeezes the positives out entirely: one slot is held for them when any fired.
 */
export function detectActions(inputs: ActionInputs): Action[] {
  const all = [
    ...positionActions(inputs),
    ...finishingActions(inputs),
    ...pointsActions(inputs),
    ...setPieceActions(inputs),
  ].sort(
    (a, b) =>
      TONE_ORDER[a.tone] - TONE_ORDER[b.tone] ||
      b.impact - a.impact ||
      a.fingerprint.localeCompare(b.fingerprint),
  );
  const max = T.maxActions.value;
  const positives = all.filter((a) => a.tone === 'positive');
  const others = all.filter((a) => a.tone !== 'positive');
  const head = others.slice(0, Math.max(0, max - Math.min(1, positives.length)));
  return [...head, ...positives.slice(0, max - head.length)];
}
