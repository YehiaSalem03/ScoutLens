import { describe, expect, it } from 'vitest';
import type { PlayerMetricRow } from './context';
import { selectHighlights } from './highlights';
import { radarAxes } from './radar';

const row = (metric_id: string, percentile: number | null): PlayerMetricRow => ({
  metric_id,
  total: 10,
  per90: 0.5,
  percentile,
  pool_size: 30,
});

describe('selectHighlights', () => {
  it('picks the top-quartile metrics as strengths and bottom-quartile as weaknesses, best and worst first', () => {
    const out = selectHighlights('ST', [
      row('np_goals', 91),
      row('npxg', 80),
      row('np_shots', 76),
      row('xa', 40),
      row('key_passes', 12),
      row('box_touches', 3),
    ]);
    expect(out.strengths.map((s) => s.metric_id)).toEqual(['np_goals', 'npxg', 'np_shots']);
    expect(out.weaknesses.map((s) => s.metric_id)).toEqual(['box_touches', 'key_passes']);
    expect(out.weaknesses.every((w) => w.direction === 'weakness')).toBe(true);
  });

  it('caps each side at the configured count', () => {
    const rows = ['np_goals', 'np_shots', 'npxg', 'xa', 'key_passes', 'box_touches'].map((id, i) =>
      row(id, 99 - i),
    );
    expect(selectHighlights('ST', rows).strengths).toHaveLength(3);
  });

  it('never highlights a neutral metric, however extreme its percentile', () => {
    const out = selectHighlights('CB', [row('clearances', 99), row('tackles_won', 50)]);
    expect(out.strengths).toEqual([]);
    expect(out.considered).toBe(1);
  });

  it('treats the stored percentile as direction-adjusted, so a lower-is-better metric with a high percentile is a strength', () => {
    const out = selectHighlights('FB', [row('fouls_committed', 95)]);
    expect(out.strengths[0]).toMatchObject({
      metric_id: 'fouls_committed',
      polarity: 'lower_better',
      direction: 'strength',
    });
  });

  it('leaves panel metrics (aerials) to their own card, so the core highlights do not move', () => {
    const out = selectHighlights('CB', [
      row('aerials_won', 99),
      row('aerial_win_pct', 1),
      row('tackles_won', 90),
    ]);
    expect(out.strengths.map((s) => s.metric_id)).toEqual(['tackles_won']);
    expect(out.weaknesses).toEqual([]);
    expect(out.considered).toBe(1);
  });

  it('skips metrics without a percentile (absence is not a weakness) and metrics outside the group', () => {
    const out = selectHighlights('ST', [row('np_goals', null), row('tackles_won', 2)]);
    expect(out.considered).toBe(0);
    expect(out.weaknesses).toEqual([]);
  });
});

describe('radarAxes', () => {
  it('leaves out axes with no percentile instead of drawing them at zero', () => {
    const axes = radarAxes('ST', [
      row('np_goals', 80),
      row('npxg', null),
      row('xa', 60),
      row('np_shots', 10),
    ]);
    expect(axes.map((a) => a.metric_id)).toEqual(['np_goals', 'np_shots', 'xa']);
  });

  it('never gives a spoke to a panel metric', () => {
    const axes = radarAxes('CB', [
      row('tackles_won', 50),
      row('aerials_won', 90),
      row('aerial_win_pct', 90),
    ]);
    expect(axes.map((a) => a.metric_id)).toEqual(['tackles_won']);
  });

  it('puts key metrics first and caps the axis count', () => {
    const ids = [
      'np_goals',
      'np_shots',
      'npxg',
      'xa',
      'key_passes',
      'assists',
      'box_touches',
      'dribbles_completed',
      'dribble_success_pct',
      'progressive_carries',
      'pressures',
    ];
    const axes = radarAxes(
      'ST',
      ids.map((id) => row(id, 50)),
    );
    expect(axes).toHaveLength(8);
    expect(axes.slice(0, 4).map((a) => a.metric_id)).toEqual([
      'np_goals',
      'np_shots',
      'npxg',
      'xa',
    ]);
  });
});
