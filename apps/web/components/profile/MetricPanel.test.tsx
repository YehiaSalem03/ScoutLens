import { render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCard } from '@/test/factories';
import { MetricPanelVisual } from './MetricPanel';
import { profileVisual } from './profile-slot';

vi.mock('@number-flow/react', () => ({
  default: (props: { value: number; 'aria-label'?: string }) => {
    const Host = 'number-flow-react' as unknown as React.ElementType;
    return <Host data-value={props.value} aria-label={props['aria-label']} />;
  },
}));

/** jsdom has no IntersectionObserver; nothing scrolls into view here. */
class IdleObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}
beforeEach(() => vi.stubGlobal('IntersectionObserver', IdleObserver));
afterEach(() => vi.unstubAllGlobals());

const rows = [
  {
    metric_id: 'aerials_won',
    label: 'Aerial duels won',
    unit: 'per 90',
    kind: 'per90',
    polarity: 'higher_better',
    total: 63,
    per90: 2.41,
    percentile: 81,
    estimated: false,
  },
  {
    metric_id: 'aerials_lost',
    label: 'Aerial duels lost',
    unit: 'per 90',
    kind: 'per90',
    polarity: 'neutral',
    total: 35,
    per90: 1.34,
    percentile: 64,
    estimated: false,
  },
  {
    metric_id: 'aerial_win_pct',
    label: 'Aerial win rate',
    unit: '%',
    kind: 'rate',
    polarity: 'higher_better',
    total: 64.28571,
    per90: null,
    percentile: 70,
    estimated: false,
  },
];
const card = makeCard({ id: 'aerials', title: 'Aerial duels', type: 'table', rows });

describe('MetricPanelVisual', () => {
  it('draws the ranked metrics as percentile bars with their exact figures', () => {
    render(<MetricPanelVisual card={card} />);
    const list = screen.getByRole('list', { name: 'Aerial duels' });
    const meters = within(list).getAllByRole('meter');
    expect(meters.map((m) => m.getAttribute('aria-label'))).toEqual([
      'Aerial duels won',
      'Aerial win rate',
    ]);
    expect(screen.getByText('2.41 per 90')).toBeVisible();
    expect(screen.getByText('64.3%')).toBeVisible();
  });

  it('shows a neutral metric as a figure for context, never as a ranked bar', () => {
    render(<MetricPanelVisual card={card} />);
    expect(screen.queryByRole('meter', { name: 'Aerial duels lost' })).not.toBeInTheDocument();
    expect(screen.getByText('For context, not ranked')).toBeVisible();
    expect(screen.getByText('Aerial duels lost')).toBeVisible();
    expect(screen.getByText('1.34 per 90')).toBeVisible();
  });

  it('is the visual the profile picks for the aerials card', () => {
    render(<>{profileVisual(card)}</>);
    expect(screen.getByRole('list', { name: 'Aerial duels' })).toBeInTheDocument();
  });
});
