import { describe, expect, it } from 'vitest';
import { DashboardSchema } from './dashboard';

describe('DashboardSchema', () => {
  const base = {
    view: 'all',
    charts: [],
    failed_charts: [],
    has_data: false,
    period: null,
    period_applied_to: 0,
    period_scopes: [],
  };

  it('accepts an empty dashboard that names a failure', () => {
    expect(DashboardSchema.safeParse({ ...base, failed_charts: ['radar'] }).success).toBe(true);
  });

  it('rejects a period_applied_to that disagrees with the cards', () => {
    expect(DashboardSchema.safeParse({ ...base, period_applied_to: 2 }).success).toBe(false);
  });
});
