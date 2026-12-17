import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { makeCard } from '@/test/factories';
import { KeyMetricsVisual } from './KeyMetrics';

const row = (over: Record<string, unknown>) => ({
  metric_id: 'np_goals',
  label: 'Non-penalty goals',
  unit: 'per 90',
  kind: 'per90',
  total: null,
  per90: 0.31,
  percentile: 48,
  percentile_lo: 20,
  percentile_hi: 80,
  estimated: false,
  ...over,
});
const card = (rows: Record<string, unknown>[], meta: Record<string, unknown> = {}) =>
  makeCard({ id: 'key_metrics_table', title: 'Key metrics', type: 'table', rows, meta });

describe('KeyMetricsVisual', () => {
  it('shows a published row at once, with its range', () => {
    const { container } = render(<KeyMetricsVisual card={card([row({})])} />);
    expect(screen.getByRole('meter', { name: 'Non-penalty goals' })).toHaveAttribute(
      'aria-valuetext',
      '48th percentile, 80% range 20th to 80th',
    );
    expect(container.querySelector('[data-interval]')).not.toBeNull();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('keeps estimates for a player under the bar behind a toggle, marked with a tilde', async () => {
    render(<KeyMetricsVisual card={card([row({ estimated: true })], { minutes: 320 })} />);
    const toggle = screen.getByRole('button', { name: 'Show estimates (320 minutes played)' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(toggle);
    expect(screen.getByRole('button', { name: 'Hide estimates' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(screen.getByText('~0.31 per 90')).toBeVisible();
  });
});
