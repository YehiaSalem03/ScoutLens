import { readFileSync } from 'node:fs';
import { DuckDBInstance, type DuckDBConnection } from '@duckdb/node-api';
import { metricById, POSITION_GROUPS } from '@scoutlens/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../data/duckdb.service';
import { REPORT_METRIC_IDS, REPORT_PHRASES } from './report.catalog';
import {
  buildReportMetrics,
  readReportMetrics,
  reportMetricsCard,
  reportMode,
  type MetricStat,
} from './report.metrics';

const stat = (metric_id: string, over: Partial<MetricStat> = {}): MetricStat => ({
  metric_id,
  total: 10,
  per90: 0.5,
  percentile: 60,
  pool_size: 40,
  r_half: 0.8,
  minutes_to_reliable: 500,
  shrunk: 0.4,
  pct: 55,
  pct_lo: 45,
  pct_hi: 65,
  ...over,
});

const build = (stats: MetricStat[], minutes = 1000, group: 'ST' | 'CB' | 'GK' = 'ST') =>
  buildReportMetrics(group, minutes, stats, new Map());
const first = (s: MetricStat, minutes?: number) => build([s], minutes).rows[0]!;

describe('report catalog', () => {
  it('lists only metrics ranked for the group, each with a theme', () => {
    for (const group of POSITION_GROUPS) {
      for (const id of REPORT_METRIC_IDS[group]) {
        expect(metricById(id)?.groups, `${group} ${id}`).toContain(group);
        expect(REPORT_PHRASES[id], id).toBeDefined();
      }
    }
  });
});

describe('buildReportMetrics', () => {
  it('sets the mode from the minutes, at each boundary', () => {
    expect([900, 899, 300, 299].map(reportMode)).toEqual([
      'ranked',
      'estimated',
      'estimated',
      'totals',
    ]);
  });

  it('keeps the published percentile and takes the range from the estimate', () => {
    expect(first(stat('npxg'))).toMatchObject({
      percentile: 60,
      percentile_lo: 45,
      percentile_hi: 65,
      estimated: false,
      per90: 0.5,
      total: 10,
    });
  });

  it('falls back to the estimate, flagged, when there is no published percentile', () => {
    expect(first(stat('npxg', { percentile: null, per90: null }), 600)).toMatchObject({
      percentile: 55,
      estimated: true,
      per90: 0.4,
      total: 10,
    });
    // A rate keeps its percentage in `total`.
    const rate = buildReportMetrics(
      'ST',
      600,
      [stat('aerial_win_pct', { percentile: null, total: 100, per90: null, shrunk: 62 })],
      new Map(),
    ).rows[0];
    expect(rate).toMatchObject({ total: 62, per90: null, estimated: true });
  });

  it('leaves a metric with no estimate and no published figure without a percentile', () => {
    const row = first(
      stat('npxg', { percentile: null, shrunk: null, pct: null, pct_lo: null, pct_hi: null }),
    );
    expect(row).toMatchObject({ percentile: null, percentile_lo: null, estimated: false });
  });

  it('ranks nothing under 300 minutes', () => {
    expect(first(stat('npxg'), 299)).toMatchObject({
      percentile: null,
      percentile_lo: null,
      percentile_hi: null,
      estimated: false,
    });
  });

  it('marks a figure noisy on too few minutes or no stability, not when reliability is unknown', () => {
    expect(first(stat('npxg', { minutes_to_reliable: 1000 }), 999).noisy).toBe(true);
    expect(first(stat('npxg', { minutes_to_reliable: 1000 }), 1000).noisy).toBe(false);
    expect(first(stat('npxg', { r_half: 0, minutes_to_reliable: null }), 3000).noisy).toBe(true);
    expect(first(stat('npxg', { r_half: null, minutes_to_reliable: null })).noisy).toBe(false);
  });

  it('puts the raw per-90 beside an adjusted count', () => {
    const rows = build(
      [stat('tackles_won_padj', { per90: 2.5 }), stat('tackles_won', { per90: 2 })],
      1000,
      'CB',
    ).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ per90: 2.5, raw_per90: 2 });
  });

  it('names a sample of one in the singular', () => {
    const label = (n: number) =>
      buildReportMetrics(
        'GK',
        120,
        [stat('gk_goals_prevented')],
        new Map([['gk_goals_prevented', n]]),
      ).rows[0]?.sample_label;
    expect(label(1)).toBe('shot on target faced');
    expect(label(2)).toBe('shots on target faced');
  });

  it('gives season totals as facts, except to a goalkeeper', () => {
    const stats = [stat('np_goals', { total: 6 }), stat('assists', { total: 0 })];
    expect(build(stats).facts).toEqual({ np_goals: 6, assists: 0 });
    expect(build(stats, 1000, 'GK').facts).toEqual({ np_goals: null, assists: null });
    expect(build([]).facts).toEqual({ np_goals: null, assists: null });
  });

  it('keeps reliability out of the card and says why an empty card is empty', () => {
    const data = build([stat('npxg')]);
    const card = reportMetricsCard(data, 'ST', '9001_1', 1000.4);
    expect(card.meta).toEqual({
      position_group: 'ST',
      comp_season: '9001_1',
      minutes: 1000,
      pool_size: 40,
      mode: 'ranked',
    });
    expect(card.rows[0]).not.toHaveProperty('reliable');
    const none = reportMetricsCard(
      buildReportMetrics(null, 1000, [], new Map()),
      null,
      '9001_1',
      1000,
    );
    expect(none.empty_reason).toMatch(/no position group/);
  });
});

describe('readReportMetrics', () => {
  let instance: DuckDBInstance;
  let conn: DuckDBConnection;
  const db: Db = {
    async all<T>(sql: string, values?: (string | number | boolean | null)[]) {
      return (await conn.runAndReadAll(sql, values)).getRowObjectsJson() as T[];
    },
  };

  beforeAll(async () => {
    instance = await DuckDBInstance.create(':memory:');
    conn = await instance.connect();
    const schema = readFileSync(
      new URL('../../../../data/pipeline/sql/schema.sql', import.meta.url),
      'utf8',
    ).replace(/--.*$/gm, '');
    for (const statement of schema.split(';')) {
      if (statement.trim()) await conn.run(statement);
    }
    await conn.run(`INSERT INTO matches (match_id, comp_season) VALUES (1, 'a'), (2, 'b')`);
    await conn.run(
      `INSERT INTO player_season_metric VALUES
       ('a', 1, 'gk_goals_prevented', 1.5, 0.1, 70, 30),
       ('a', 1, 'pass_completion_pct', 70, NULL, 40, 30)`,
    );
    await conn.run(
      `INSERT INTO player_season_shrunk VALUES
       ('a', 1, 'pass_completion_pct', 1000, 69, 65, 73, 3, NULL, 38, 25, 52)`,
    );
    await conn.run(
      `INSERT INTO metric_reliability VALUES ('a', 'gk_goals_prevented', -0.1, 30, NULL)`,
    );
    await conn.run(
      `INSERT INTO player_match_metric VALUES
       ('a', 1, 1, 'passes_attempted', 90, 20), ('a', 1, 1, 'passes_attempted', 90, 34),
       ('b', 2, 1, 'passes_attempted', 90, 500)`,
    );
    // Counted: on target, not a penalty, this season, this keeper.
    const shot = (
      n: number,
      match: number,
      keeper: number,
      penalty: boolean,
      xgot: string,
      goal = false,
    ) =>
      `('00000000-0000-0000-0000-${String(n).padStart(12, '0')}', ${match}, ${keeper}, ${penalty}, ${xgot}, ${goal})`;
    await conn.run(
      `INSERT INTO shots (event_id, match_id, gk_id, is_penalty, xgot, is_goal) VALUES ${[
        shot(1, 1, 1, false, '0.3'),
        shot(2, 1, 1, false, '0.6', true),
        shot(3, 1, 1, true, '0.8', true),
        shot(4, 1, 1, false, 'NULL'),
        shot(5, 2, 1, false, '0.2'),
        shot(6, 1, 2, false, '0.2'),
      ].join(',')}`,
    );
  });
  afterAll(() => {
    conn.closeSync();
    instance.closeSync();
  });

  it('joins the figures, the range and reliability, and counts the samples of one season', async () => {
    const data = await readReportMetrics(db, 1, 'a', 'GK', 1000);
    const [prevented, passing] = data.rows;
    expect(prevented).toMatchObject({
      metric_id: 'gk_goals_prevented',
      percentile: 70,
      percentile_lo: null,
      noisy: true,
      sample: 2,
      sample_label: 'shots on target faced',
    });
    expect(passing).toMatchObject({
      percentile: 40,
      percentile_lo: 25,
      percentile_hi: 52,
      total: 70,
      sample: 54,
      sample_label: 'passes',
      noisy: false,
    });
    expect(data.pool_size).toBe(30);
    expect(data.faced?.goals).toBe(1);
    expect(data.faced?.xgot).toBeCloseTo(0.9);
    expect((await readReportMetrics(db, 1, 'a', 'CB', 1000)).faced).toBeNull();
  });
});
