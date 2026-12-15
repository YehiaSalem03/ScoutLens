import type { Card } from '@scoutlens/shared';
import type { PlayerSearchPage, PlayerSearchRow } from '@/lib/api';

/** A valid, data-bearing card; tests override only what they exercise. */
export function makeCard(overrides: Partial<Card> = {}): Card {
  return {
    id: 'c1',
    title: 'Test card',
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
    ...overrides,
  };
}

export function makeRow(
  id: number,
  name: string,
  overrides: Partial<PlayerSearchRow> = {},
): PlayerSearchRow {
  return {
    player_id: id,
    name,
    nickname: null,
    comp_season: '2/27',
    team_id: 1,
    team_name: 'Synthetic FC',
    position_group: 'ST',
    role_label: null,
    minutes: 1800,
    matches: 20,
    age: 24,
    score: null,
    matched: [],
    key_metrics: [
      {
        metric_id: 'npxg_per90',
        label: 'npxG / 90',
        unit: '',
        kind: 'per90',
        polarity: 'higher_better',
        total: 8,
        per90: 0.4,
        percentile: 82,
      },
    ],
    ...overrides,
  };
}

export function makePage(
  items: PlayerSearchPage['items'],
  overrides: Partial<PlayerSearchPage> = {},
): PlayerSearchPage {
  return {
    items,
    page: 1,
    page_size: 20,
    total: items.length,
    sort: 'minutes',
    dir: 'desc',
    excluded_low_minutes: 0,
    age_unknown_excluded: null,
    ...overrides,
  };
}
