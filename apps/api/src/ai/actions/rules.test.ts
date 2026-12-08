import type { Card } from '@scoutlens/shared';
import { describe, expect, it } from 'vitest';
import { ActionSchema, evidenceHash } from './action';
import { detectActions, type ActionInputs } from './rules';

function card(id: string, over: Partial<Card>): Card {
  return {
    id,
    title: id,
    type: 'kpi',
    subtitle: '',
    labels: [],
    series: [],
    kpis: [],
    rows: [],
    insight: '',
    insight_source: 'deterministic',
    insight_basis: '',
    suggested_questions: [],
    has_data: true,
    empty_reason: null,
    caveats: [],
    meta: {},
    period_scope: 'snapshot',
    period: null,
    ...over,
  } as Card;
}

const base = { teamId: 12, compSeason: '9001_1' };
const inputs = (cards: ActionInputs['cards']): ActionInputs => ({ ...base, cards });

const weak = card('weak_positions', {
  type: 'bar',
  rows: [
    { position_group: 'CB', label: 'Centre-back', weighted_percentile: 21.46, minutes: 3000, status: 'weak' },
    { position_group: 'ST', label: 'Striker', weighted_percentile: 80, minutes: 2500, status: 'strong' },
    { position_group: 'GK', label: 'Goalkeeper', weighted_percentile: 50, minutes: 3400, status: 'typical' },
  ],
});
const bridge = (finishing: number) =>
  card('gd_bridge', { type: 'waterfall', rows: [{ key: 'xg_difference', value: 4 }, { key: 'finishing', value: finishing }] });
const points = (left: number) =>
  card('points_left', { kpis: [{ id: 'points_left', value: left, pts: 60, xpts: 60 + left }] });
const style = (share: number) =>
  card('team_style', { type: 'percentile_bars', kpis: [{ id: 'set_piece_xg_share', value: share }] });

describe('detectActions', () => {
  it('asks to scout a weak group (with a pre-filtered search) and protects a strong one', () => {
    const actions = detectActions(inputs({ weak_positions: weak }));
    expect(actions.map((a) => [a.rule, a.tone])).toEqual([
      ['weak_position', 'risk'],
      ['strong_position', 'positive'],
    ]);
    expect(actions[0]).toMatchObject({
      fingerprint: 'weak_position:12:9001_1:CB',
      cta: { kind: 'search', params: { pos: 'CB' } },
    });
    expect(actions[0]!.detail).toContain('21.5th percentile');
    expect(actions[1]!.cta).toBeNull();
  });

  it('flags a finishing surplus as a risk and a shortfall as a positive, nothing in between', () => {
    expect(detectActions(inputs({ gd_bridge: bridge(5.2) })).map((a) => [a.rule, a.tone])).toEqual([
      ['finishing_regression', 'risk'],
    ]);
    expect(detectActions(inputs({ gd_bridge: bridge(-6) })).map((a) => [a.rule, a.tone])).toEqual([
      ['finishing_shortfall', 'positive'],
    ]);
    expect(detectActions(inputs({ gd_bridge: bridge(4.9) }))).toEqual([]);
  });

  it('reads points against expectation in both directions', () => {
    expect(detectActions(inputs({ points_left: points(-8) }))[0]).toMatchObject({
      rule: 'points_above_expectation',
      tone: 'risk',
    });
    expect(detectActions(inputs({ points_left: points(7) }))[0]).toMatchObject({
      rule: 'points_below_expectation',
      tone: 'positive',
    });
    expect(detectActions(inputs({ points_left: points(3) }))).toEqual([]);
  });

  it('flags set-piece reliance from the team_style card at the configured share', () => {
    const fired = detectActions(inputs({ team_style: style(0.43) }));
    expect(fired).toHaveLength(1);
    expect(fired[0]).toMatchObject({ rule: 'set_piece_reliance', tone: 'opportunity' });
    expect(fired[0]!.evidence[0]).toMatchObject({ card_id: 'team_style', value: 43 });
    expect(detectActions(inputs({ team_style: style(0.35) }))).toEqual([]);
  });

  it('stays silent when an input card is missing or empty instead of guessing', () => {
    expect(detectActions(inputs({}))).toEqual([]);
    const empty = card('weak_positions', { has_data: false, rows: [], empty_reason: 'No group has enough minutes.' });
    expect(detectActions(inputs({ weak_positions: empty }))).toEqual([]);
  });

  it('every action validates, and each evidence item names a card', () => {
    const all = detectActions(
      inputs({ weak_positions: weak, gd_bridge: bridge(6), points_left: points(-9), team_style: style(0.45) }),
    );
    expect(all.length).toBeGreaterThan(3);
    for (const a of all) {
      expect(ActionSchema.safeParse(a).success).toBe(true);
      expect(a.evidence.every((e) => e.card_id.length > 0)).toBe(true);
    }
    // Risks sort ahead of opportunities ahead of positives.
    const order = all.map((a) => a.tone);
    expect(order).toEqual([...order].sort((x, y) => ['risk', 'opportunity', 'positive'].indexOf(x) - ['risk', 'opportunity', 'positive'].indexOf(y)));
  });

  it('keeps one slot for a positive when the cap would otherwise drop it', () => {
    const many = card('weak_positions', {
      type: 'bar',
      rows: ['CB', 'FB', 'DM_CM', 'AM_W', 'GK', 'ST'].map((g, i) => ({
        position_group: g,
        label: g,
        weighted_percentile: i === 5 ? 90 : 10,
        status: i === 5 ? 'strong' : 'weak',
      })),
    });
    const actions = detectActions(inputs({ weak_positions: many, gd_bridge: bridge(8), points_left: points(-9) }));
    expect(actions).toHaveLength(6);
    expect(actions.some((a) => a.tone === 'positive')).toBe(true);
  });
});

describe('fingerprint vs evidence_hash', () => {
  it('keeps the fingerprint when the figures move and changes the hash', () => {
    const a = detectActions(inputs({ gd_bridge: bridge(5.2) }))[0]!;
    const b = detectActions(inputs({ gd_bridge: bridge(7.9) }))[0]!;
    expect(b.fingerprint).toBe(a.fingerprint);
    expect(b.evidence_hash).not.toBe(a.evidence_hash);
  });

  it('is stable for the same figures', () => {
    const e = [{ card_id: 'c', label: 'l', value: 1, unit: 'u' }];
    expect(evidenceHash(e)).toBe(evidenceHash([...e]));
    expect(evidenceHash(e)).toHaveLength(12);
  });
});
