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
    {
      position_group: 'CB',
      label: 'Centre-back',
      weighted_percentile: 21.46,
      minutes: 3000,
      status: 'weak',
    },
    {
      position_group: 'ST',
      label: 'Striker',
      weighted_percentile: 80,
      minutes: 2500,
      status: 'strong',
    },
    {
      position_group: 'GK',
      label: 'Goalkeeper',
      weighted_percentile: 50,
      minutes: 3400,
      status: 'typical',
    },
  ],
});
const bridge = (finishing: number) =>
  card('gd_bridge', {
    type: 'waterfall',
    rows: [
      { key: 'xg_difference', value: 4 },
      { key: 'finishing', value: finishing },
    ],
  });
const bridgeNoXg = (finishing: number) =>
  card('gd_bridge', { type: 'waterfall', rows: [{ key: 'finishing', value: finishing }] });
const points = (left: number) =>
  card('points_left', { kpis: [{ id: 'points_left', value: left, pts: 60, xpts: 60 + left }] });
const style = (share: number, totalXg = 50) =>
  card('team_style', {
    type: 'percentile_bars',
    kpis: [
      { id: 'set_piece_xg_share', value: share, set_piece_xg: share * totalXg, total_xg: totalXg },
    ],
  });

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
    expect(actions[0]!.detail).toContain('21st percentile');
    expect(actions[1]!.cta).toBeNull();
  });

  it('words a position rating as a score, never as a percentile', () => {
    const rated = card('weak_positions', {
      rows: [
        {
          position_group: 'CB',
          label: 'Centre-back',
          weighted_percentile: 21.46,
          minutes: 5000,
          status: 'weak',
          basis: 'rating',
          targets: [
            {
              name: 'A Target',
              team: 'Other FC',
              weighted_percentile: 77,
              rating_group: 'CB',
              pool_note: 'rated among 62 centre-backs',
            },
          ],
        },
      ],
    });
    const [action] = detectActions(inputs({ weak_positions: rated }));
    expect(action!.detail).toContain('an average rating of 21 out of 100');
    expect(`${action!.detail} ${action!.why}`).not.toMatch(/percentile/);
    expect(action!.evidence.map((e) => e.unit)).not.toContain('percentile');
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
    expect(fired[0]!.impact).toBeCloseTo(0.43 * 50 - 0.4 * 50, 1);
    expect(detectActions(inputs({ team_style: style(0.35) }))).toEqual([]);
  });

  it('stays silent when an input card is missing or empty instead of guessing', () => {
    expect(detectActions(inputs({}))).toEqual([]);
    const empty = card('weak_positions', {
      has_data: false,
      rows: [],
      empty_reason: 'No group has enough minutes.',
    });
    expect(detectActions(inputs({ weak_positions: empty }))).toEqual([]);
  });

  it('gives every rule a plain-language explain and next, with no jargon', () => {
    const all = [
      ...detectActions(
        inputs({
          weak_positions: weak,
          gd_bridge: bridge(6),
          points_left: points(-9),
          team_style: style(0.5),
        }),
      ),
      ...detectActions(inputs({ gd_bridge: bridge(-6), points_left: points(8) })),
    ];
    expect(new Set(all.map((a) => a.rule)).size).toBeGreaterThanOrEqual(6);
    for (const a of all) {
      expect(a.explain.length).toBeGreaterThan(20);
      expect(a.next.length).toBeGreaterThan(20);
      expect(`${a.explain} ${a.next}`).not.toMatch(/\bx(G|T|Pts)\b|percentile|PPDA/i);
    }
  });

  it('every action validates, and each evidence item names a card', () => {
    const all = detectActions(
      inputs({
        weak_positions: weak,
        gd_bridge: bridge(6),
        points_left: points(-9),
        team_style: style(0.45),
      }),
    );
    expect(all.length).toBeGreaterThan(3);
    for (const a of all) {
      expect(ActionSchema.safeParse(a).success).toBe(true);
      expect(a.evidence.every((e) => e.card_id.length > 0)).toBe(true);
    }
    // Risks sort ahead of opportunities ahead of positives.
    const order = all.map((a) => a.tone);
    expect(order).toEqual(
      [...order].sort(
        (x, y) =>
          ['risk', 'opportunity', 'positive'].indexOf(x) -
          ['risk', 'opportunity', 'positive'].indexOf(y),
      ),
    );
  });

  it('keeps one slot for a positive when the cap would otherwise drop it', () => {
    const many = card('weak_positions', {
      type: 'bar',
      rows: ['CB', 'FB', 'DM_CM', 'AM_W', 'GK', 'ST'].map((g, i) => ({
        position_group: g,
        label: g,
        weighted_percentile: i === 5 ? 90 : 10,
        minutes: 2000,
        status: i === 5 ? 'strong' : 'weak',
      })),
    });
    const actions = detectActions(
      inputs({ weak_positions: many, gd_bridge: bridge(8), points_left: points(-9) }),
    );
    expect(actions).toHaveLength(6);
    expect(actions.some((a) => a.tone === 'positive')).toBe(true);
  });
});

describe('impact, why and evidence', () => {
  it('gives every action an impact, a why and at least two distinct evidence items', () => {
    const all = detectActions(
      inputs({
        weak_positions: weak,
        gd_bridge: bridge(6),
        points_left: points(-9),
        team_style: style(0.45),
      }),
    );
    expect(all.length).toBeGreaterThan(3);
    for (const a of all) {
      expect(a.why.length).toBeGreaterThan(10);
      expect(a.impact).toBeGreaterThanOrEqual(0);
      expect(a.evidence.length).toBeGreaterThanOrEqual(2);
      expect(new Set(a.evidence.map((e) => e.label)).size).toBe(a.evidence.length);
    }
  });

  it('computes each documented impact', () => {
    // CB: (33 - 21.46) x 3000 / (3000 + 2500 + 3400) of the ranked minutes.
    const cb = detectActions(inputs({ weak_positions: weak })).find(
      (a) => a.rule === 'weak_position',
    )!;
    expect(cb.impact).toBeCloseTo(((33 - 21.46) * 3000) / 8900, 1);
    expect(detectActions(inputs({ gd_bridge: bridge(-6) }))[0]!.impact).toBe(6);
    expect(detectActions(inputs({ points_left: points(-8) }))[0]!.impact).toBe(8);
  });

  it('drops a rule that has only one signal', () => {
    expect(detectActions(inputs({ gd_bridge: bridgeNoXg(8) }))).toEqual([]);
    const lone = card('team_style', { kpis: [{ id: 'set_piece_xg_share', value: 0.5 }] });
    expect(detectActions(inputs({ team_style: lone }))).toEqual([]);
    const noMinutes = card('weak_positions', {
      rows: [
        { position_group: 'CB', label: 'Centre-back', weighted_percentile: 10, status: 'weak' },
      ],
    });
    expect(detectActions(inputs({ weak_positions: noMinutes }))).toEqual([]);
  });

  it('applies the sample gates', () => {
    const thin = card('weak_positions', {
      rows: [
        {
          position_group: 'CB',
          label: 'Centre-back',
          weighted_percentile: 10,
          minutes: 300,
          status: 'weak',
        },
      ],
    });
    expect(detectActions(inputs({ weak_positions: thin }))).toEqual([]);
    expect(detectActions(inputs({ team_style: style(0.5, 6) }))).toEqual([]);
  });

  it('orders by impact within a tone', () => {
    const two = card('weak_positions', {
      rows: [
        {
          position_group: 'CB',
          label: 'Centre-back',
          weighted_percentile: 30,
          minutes: 3000,
          status: 'weak',
        },
        {
          position_group: 'FB',
          label: 'Full-back',
          weighted_percentile: 5,
          minutes: 3000,
          status: 'weak',
        },
      ],
    });
    const rules = detectActions(inputs({ weak_positions: two }));
    expect(rules.map((a) => a.fingerprint.split(':').pop())).toEqual(['FB', 'CB']);
    expect(rules[0]!.impact).toBeGreaterThan(rules[1]!.impact);
  });

  it('names the type a target was suggested as', () => {
    const typed = card('weak_positions', {
      rows: [
        {
          position_group: 'ST',
          label: 'Striker',
          weighted_percentile: 20,
          minutes: 3000,
          status: 'weak',
          targets: [{ name: 'Ana Silva', weighted_percentile: 88, type_label: 'Creative striker' }],
        },
      ],
    });
    const action = detectActions(inputs({ weak_positions: typed }))[0]!;
    expect(action.evidence.at(-1)!.label).toBe('Target: Ana Silva, creative striker');
  });

  it('lists suggested targets as evidence without changing the hash', () => {
    const withTargets = card('weak_positions', {
      rows: [
        {
          position_group: 'CB',
          label: 'Centre-back',
          weighted_percentile: 20,
          minutes: 3000,
          status: 'weak',
          targets: [
            {
              player_id: 9,
              name: 'Ana Silva',
              team: 'Rovers',
              weighted_percentile: 88.04,
              minutes: 2500,
              role_label: 'Ball-playing CB',
            },
            {
              player_id: 10,
              name: 'Bo Lee',
              team: null,
              weighted_percentile: 80,
              minutes: 2000,
              role_label: null,
            },
          ],
        },
      ],
    });
    const bare = card('weak_positions', {
      rows: [
        {
          position_group: 'CB',
          label: 'Centre-back',
          weighted_percentile: 20,
          minutes: 3000,
          status: 'weak',
        },
      ],
    });
    const a = detectActions(inputs({ weak_positions: withTargets }))[0]!;
    expect(a.evidence.map((e) => e.label)).toEqual([
      'Centre-back weighted percentile',
      'Centre-back minutes of ranked players',
      'Target: Ana Silva (Rovers)',
      'Target: Bo Lee',
    ]);
    expect(a.evidence[2]).toMatchObject({ value: 88, unit: 'percentile' });
    expect(a.evidence_hash).toBe(detectActions(inputs({ weak_positions: bare }))[0]!.evidence_hash);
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
