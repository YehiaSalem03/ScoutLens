import { describe, expect, it } from 'vitest';
import { buildSummaryPoints, type SummaryHeader } from './report.summary';
import type { GoalsCheck, ReportMetrics, ReportRow } from './report.metrics';

const player = (over: Partial<SummaryHeader> = {}): SummaryHeader => ({
  position_group: 'AM_W',
  role_label: 'Creator',
  team_name: 'Alpha FC',
  age_at_start: 25.8,
  minutes: 2000,
  matches: 25,
  ...over,
});

/** A steady mid-table figure with a range; each test changes what it is about. */
const row = (metric_id: string, over: Partial<ReportRow> = {}): ReportRow => ({
  metric_id,
  label: metric_id,
  family: 'creating',
  unit: 'per 90',
  kind: 'per90',
  percentile: 50,
  percentile_lo: 40,
  percentile_hi: 60,
  estimated: false,
  per90: 1,
  total: 20,
  raw_per90: null,
  sample: null,
  sample_label: null,
  noisy: false,
  reliable: true,
  ...over,
});

const at = (id: string, percentile: number, lo: number | null, hi: number | null, more = {}) =>
  row(id, { percentile, percentile_lo: lo, percentile_hi: hi, ...more });

const NO_GOALS: GoalsCheck = { percentile: null, percentile_hi: null, goals: null, npxg: null };

const figures = (rows: ReportRow[], over: Partial<ReportMetrics> = {}): ReportMetrics => ({
  mode: 'ranked',
  rows,
  pool_size: 40,
  goals: NO_GOALS,
  facts: { np_goals: 6, assists: 19 },
  faced: null,
  ...over,
});

function points(metrics: ReportMetrics | null, header = player()) {
  const [type, standsOut, worry, certainty] = buildSummaryPoints(header, metrics).map(
    (p) => p.text,
  ) as [string, string, string, string];
  return { type, standsOut, worry, certainty };
}

describe('buildSummaryPoints', () => {
  it('always gives the four points in order', () => {
    expect(buildSummaryPoints(player(), null).map((p) => p.id)).toEqual([
      'type',
      'stands_out',
      'worry',
      'certainty',
    ]);
  });

  it('says what kind of player this is, leaving out what is not known', () => {
    expect(points(figures([])).type).toBe(
      'Creator at Alpha FC, 25 at the start of the season. 2,000 minutes in 25 matches, with 6 non-penalty goals and 19 assists.',
    );
    const thin = figures([], { facts: { np_goals: 1, assists: 1 } });
    expect(
      points(
        thin,
        player({ role_label: null, team_name: null, age_at_start: null, minutes: 90, matches: 1 }),
      ).type,
    ).toBe(
      'Attacking midfielder or winger. 90 minutes in 1 match, with 1 non-penalty goal and 1 assist. Roles are only given from 900 minutes.',
    );
    expect(points(figures([]), player({ position_group: 'GK', role_label: 'Keeper' })).type).toBe(
      'Keeper at Alpha FC, 25 at the start of the season. 2,000 minutes in 25 matches.',
    );
  });

  it('names figures from the 75th and to the 25th percentile, and no further in', () => {
    const p = points(
      figures([
        at('xa', 75, 55, 90),
        at('npxg', 74.9, 55, 90, { family: 'scoring' }),
        at('pressures', 25, 10, 40, { family: 'pressing' }),
        at('dispossessed', 25.1, 10, 40, { family: 'carrying' }),
      ]),
    );
    expect(p.standsOut).toBe('Creates good chances for others (75th percentile, likely 55 to 90).');
    expect(p.worry).toBe('Presses little (25th percentile, likely 10 to 40).');
  });

  it('takes at most one per theme and three in all, the well-supported ones first', () => {
    const p = points(
      figures([
        at('sca', 99, 30, 100),
        at('xa', 90, 50, 95),
        at('npxg', 95, 80, 99, { family: 'scoring' }),
        at('progressive_carries', 85, 49, 95, { family: 'carrying' }),
        at('pressures', 80, 60, 90, { family: 'pressing' }),
      ]),
    );
    // sca shares a theme with the better supported xa; the unsupported carrying figure comes last.
    expect(p.standsOut).toBe(
      'Gets good chances (95th percentile, likely 80 to 99). Creates good chances for others (90th, likely 50 to 95). Presses a lot (80th, likely 60 to 90).',
    );
    const unsure = points(figures([at('progressive_carries', 85, 49, 95)]));
    expect(unsure.standsOut).toBe(
      'Carries the ball forward (85th percentile, likely 49 to 95, less certain).',
    );
  });

  it('judges a figure with no range by whether it is steady', () => {
    const steady = points(figures([at('xa', 90, null, null)]));
    expect(steady.standsOut).toBe('Creates good chances for others (90th percentile).');
    const noisy = points(figures([at('xa', 90, null, null, { reliable: false, noisy: true })]));
    expect(noisy.standsOut).toContain('(90th percentile, less certain)');
    const unknown = points(figures([at('xa', 10, null, null, { reliable: null })]));
    expect(unknown.worry).toContain('(10th percentile, less certain)');
  });

  it('never blames crossing', () => {
    const p = points(figures([at('crosses', 5, 1, 10), at('xa', 60, 50, 70)]));
    expect(p.standsOut).toBe(
      'Nothing ranks in the top quarter. The highest is xa (60th, likely 50 to 70).',
    );
    expect(p.worry).toBe(
      'Nothing here ranks in the bottom quarter. The lowest is xa (60th, likely 50 to 70).',
    );
  });

  it('names goals prevented either way, with its range and the small-sample note', () => {
    const keeper = (
      percentile: number,
      lo: number,
      hi: number,
      goals: number,
      over: Partial<ReportMetrics> = {},
    ) =>
      points(
        figures(
          [
            at('gk_goals_prevented', percentile, lo, hi, {
              label: 'Goals prevented',
              family: 'saving',
              noisy: true,
              reliable: false,
            }),
            at('pass_completion_pct', 50, 40, 60, { family: 'passing' }),
          ],
          { faced: { goals, xgot: 42.21 }, ...over },
        ),
        player({ position_group: 'GK' }),
      );
    const wide = keeper(98, 44, 93, 32);
    expect(wide.standsOut).toBe(
      'Concedes fewer than expected: 32 goals from 42.2 expected (98th percentile, likely 44 to 93, less certain).',
    );
    expect(wide.certainty).toBe(
      'Fair. 2,000 minutes is enough for a published rank, but 1 point named above is less certain. Goals prevented leaves out penalties and own goals, and comes from one season, which is a small sample.',
    );
    expect(keeper(70, 40, 90, 40).standsOut).toBe(
      'Nothing ranks in the top quarter. The highest is goals prevented (70th, likely 40 to 90).',
    );
    const low = keeper(13, 22, 63, 48);
    expect(low.worry).toBe(
      'Concedes more than expected: 48 goals from 42.2 expected (13th percentile, likely 22 to 63, less certain).',
    );
    expect(low.certainty).toContain(
      '1 point named above is less certain. Goals prevented leaves out',
    );
    expect(keeper(40, 20, 60, 42).worry).toBe(
      'Nothing here ranks in the bottom quarter. The lowest is goals prevented (40th, likely 20 to 60).',
    );
    // The rank and the goals disagree, the numbers are missing, or the season is only an estimate.
    const plain = 'Prevents more goals than most goalkeepers (98th percentile';
    expect(keeper(98, 60, 99, 43).standsOut).toContain(plain);
    expect(keeper(98, 60, 99, 32, { faced: null }).standsOut).toContain(plain);
    expect(keeper(98, 60, 99, 32, { mode: 'estimated' }).standsOut).toContain(
      'Early signs only: prevents more goals than most goalkeepers (98th',
    );
  });

  it('gives the highest and lowest figure when there is nothing to name', () => {
    const p = points(
      figures([
        at('xa', 72, null, null, { label: 'Aerial win rate' }),
        at('pressures', 28, 23, 43, { label: 'Pressures' }),
      ]),
    );
    expect(p.standsOut).toBe(
      'Nothing ranks in the top quarter. The highest is aerial win rate (72nd percentile).',
    );
    expect(p.worry).toBe(
      'Nothing here ranks in the bottom quarter. The lowest is pressures (28th, likely 23 to 43).',
    );
  });

  it('warns about goals only when every condition holds, in place of a third weakness', () => {
    const goals: GoalsCheck = { percentile: 80, percentile_hi: 70, goals: 12, npxg: 8.44 };
    const rows = [
      at('pressures', 5, 1, 10, { family: 'pressing' }),
      at('dispossessed', 6, 1, 10, { family: 'carrying' }),
      at('xa', 7, 1, 10),
    ];
    const warned = points(figures(rows, { goals }));
    expect(warned.worry).toBe(
      'Presses little (5th percentile, likely 1 to 10). Is often tackled on the ball (6th, likely 1 to 10). Goals may not keep coming at this rate: 12 from 8.4 expected.',
    );
    const not = (over: Partial<GoalsCheck>, header = player()) =>
      points(figures(rows, { goals: { ...goals, ...over } }), header).worry;
    for (const over of [{ percentile: 74 }, { percentile_hi: 80 }, { goals: 8 }, { npxg: 11.5 }]) {
      expect(not(over)).not.toContain('Goals may not');
    }
    // A gap of exactly one goal is enough.
    expect(not({ npxg: 11 })).toContain('Goals may not');
    expect(not({}, player({ position_group: 'DM_CM' }))).not.toContain('Goals may not');
  });

  it('calls a season under 900 minutes early signs, with estimates marked about', () => {
    const est = { estimated: true };
    const p = points(
      figures(
        [
          at('pass_completion_under_pressure_pct', 93, 66, 100, { ...est, family: 'passing' }),
          at('progressive_carries', 86, 73, 94, { ...est, family: 'carrying' }),
          at('xa', 50, 30, 70, { ...est, noisy: true, reliable: false }),
        ],
        { mode: 'estimated' },
      ),
      player({ role_label: null, minutes: 661 }),
    );
    expect(p.standsOut).toBe(
      'Early signs only: passes well under pressure (about 93rd, likely 66 to 100) and carries the ball forward (about 86th, likely 73 to 94).',
    );
    expect(p.worry).toBe(
      'Nothing here is in the bottom quarter, but 1 of the 3 figures needs more minutes to be steady.',
    );
    expect(p.certainty).toBe(
      'Low. 661 minutes is under the 900 needed for a published rank, so each figure is an estimate pulled toward the position average.',
    );
    const steady = points(
      figures([at('xa', 50, 30, 70, est)], { mode: 'estimated' }),
      player({ minutes: 899 }),
    );
    expect(steady.worry).toBe(
      'Nothing here ranks in the bottom quarter. The lowest is xa (about 50th, likely 30 to 70).',
    );
  });

  it('is good when every figure is steady and every point named is supported', () => {
    const two = [
      at('xa', 99, 96, 100),
      at('progressive_passes', 99, 99, 100, { family: 'passing' }),
    ];
    expect(points(figures(two)).certainty).toBe(
      'Good. 2,000 minutes is enough for both figures to be steady, and both strengths stay in the top half across their whole range.',
    );
    expect(points(figures([at('xa', 10, null, null)])).certainty).toBe(
      'Good. 2,000 minutes is enough for the one figure to be steady.',
    );
    expect(
      points(figures([...two, at('pressures', 10, 5, 20, { family: 'pressing' })])).certainty,
    ).toContain('every strength and weakness named stays on its side of halfway');
  });

  it('is only fair when a figure is noisy or a named point is less certain', () => {
    const p = points(
      figures([
        at('xa', 90, 30, 100),
        at('pressures', 50, 40, 60, { noisy: true, reliable: false }),
      ]),
    );
    expect(p.certainty).toBe(
      'Fair. 2,000 minutes is enough for a published rank, but 1 of the 2 figures needs more minutes to be steady and 1 point named above is less certain.',
    );
    const gk = points(
      figures([
        at('gk_goals_prevented', 50, null, null, { noisy: true, reliable: false }),
        at('pass_completion_pct', 50, 40, 60),
      ]),
      player({ position_group: 'GK' }),
    );
    expect(gk.certainty).toBe(
      'Good. 2,000 minutes is enough for the one figure to be steady. Goals prevented leaves out penalties and own goals, and comes from one season, which is a small sample.',
    );
  });

  it('says there is too little football under 300 minutes', () => {
    const p = points(
      figures([row('xa', { percentile: null })], { mode: 'totals' }),
      player({ minutes: 299 }),
    );
    expect(p.standsOut).toBe(
      'There is not enough football to rank: 299 minutes is under the 300 needed for an estimate, so no strength is named.',
    );
    expect(p.worry).toBe('There is not enough football to rank, so no weakness is named.');
    expect(p.certainty).toBe(
      'Too little to judge. 299 minutes is under the 300 needed for an estimate, so the page lists season totals only.',
    );
  });

  it('says so when nothing can be ranked or the figures could not be read', () => {
    const none = points(figures([row('xa', { percentile: null })]));
    expect(none.standsOut).toContain('No figure can be ranked');
    expect(none.certainty).toBe('Too little to judge. No figure has a rank to stand on.');
    const failed = points(null);
    expect(failed.standsOut).toContain('could not be read');
    expect(failed.type).not.toContain('goal');
    expect(failed.certainty).toContain('could not be read');
  });
});
