import { describe, expect, it } from 'vitest';
import { CardBuilder } from '../../cards/card';
import { buildCardFacts } from './card-facts';
import { buildWhyEvidence } from './why-evidence';

const subject = { kind: 'team' as const, id: 901, name: 'Alpha FC' };

function bridge() {
  return new CardBuilder({
    id: 'gd_bridge',
    title: 'Goal difference bridge',
    type: 'waterfall',
    rows: [
      {
        key: 'xg_difference',
        label: 'xG difference',
        value: 8.5,
        kind: 'delta',
        start: 0,
        end: 8.5,
      },
      { key: 'finishing', label: 'Finishing', value: 3.2, kind: 'delta', start: 8.5, end: 11.7 },
      { key: 'own_goals', label: 'Own goals', value: -1, kind: 'delta', start: 11.7, end: 10.7 },
      {
        key: 'goal_difference',
        label: 'Goal difference',
        value: 10.7,
        kind: 'total',
        start: 0,
        end: 10.7,
      },
    ],
    insight: 'Computed bridge insight.',
  }).toCard();
}

describe('buildWhyEvidence', () => {
  it('names the largest contributors as cause facts, ranked by size, never counting the total', () => {
    const card = bridge();
    const facts = buildCardFacts(card, subject);
    const ev = buildWhyEvidence(card, facts.subjectFactId, facts.registry);
    const causes = facts.registry.ofKind('cause');
    expect(causes.map((c) => c.display)).toEqual([
      'xG difference (+8.5)',
      'Finishing (+3.2)',
      'Own goals (-1)',
    ]);
    expect(causes[0]?.evidence).toEqual({ cardRef: 'gd_bridge', field: 'rows[0].value' });
    expect(ev.pack?.causes[0]).toMatchObject({ name: 'xG difference' });
    expect(ev.pack?.coverage_pct).toBe(100);
    expect(ev.pack?.caveat).toBeNull();
  });

  it('writes the deterministic "largest contributors were ..." answer from the same figures', () => {
    const card = bridge();
    const facts = buildCardFacts(card, subject);
    const ev = buildWhyEvidence(card, facts.subjectFactId, facts.registry);
    expect(ev.template).toBe(
      'On the "Goal difference bridge" card for Alpha FC, the largest contributors were xG difference (+8.5), Finishing (+3.2) and Own goals (-1).',
    );
  });

  it('ranks the rows of a non-bridge card and flags the biggest step of a line', () => {
    const card = new CardBuilder({
      id: 'form_trend',
      title: 'Form trend',
      type: 'line',
      labels: ['1', '2', '3', '4', '5', '6'],
      series: [
        {
          name: 'xG per 90',
          points: [0.3, 0.32, 0.31, 0.3, 1.4, 0.33].map((value) => ({ value })),
        },
      ],
    }).toCard();
    const facts = buildCardFacts(card, subject);
    const ev = buildWhyEvidence(card, facts.subjectFactId, facts.registry);
    expect(ev.pack?.flagged[0]?.label).toBe('5');
    expect(ev.template).toContain('biggest step in the series is at 5, from 0.3 to 1.4');
    expect(ev.notes.at(-1)).toContain('"5"');
  });

  it('refuses a pitch card with its own insight and registers no cause', () => {
    const card = new CardBuilder({
      id: 'shot_map',
      title: 'Shots',
      type: 'shot_map',
      rows: [{ x: 100, y: 40, xg: 0.2 }],
      insight: 'Computed shots insight.',
    }).toCard();
    const facts = buildCardFacts(card, subject);
    const ev = buildWhyEvidence(card, facts.subjectFactId, facts.registry);
    expect(ev.pack).toBeNull();
    expect(ev.template).toBe('Computed shots insight.');
    expect(facts.registry.ofKind('cause')).toHaveLength(0);
  });
});
