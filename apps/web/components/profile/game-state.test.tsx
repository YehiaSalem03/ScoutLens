import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import type { Dashboard } from '@scoutlens/shared';
import { describe, expect, it } from 'vitest';
import { makeCard } from '@/test/factories';
import { ProfileCards } from './ProfileCards';

const card = makeCard({
  id: 'game_state',
  title: 'Game state',
  type: 'table',
  rows: [
    { metric_id: 'minutes', label: 'Minutes in state', winning: 500, drawing: 900, losing: 60 },
    {
      metric_id: 'np_shots',
      label: 'Non-penalty shots (per 90)',
      winning: 1.2,
      drawing: 2,
      losing: null,
    },
  ],
  meta: {
    columns: [
      { key: 'label', label: 'Metric' },
      { key: 'winning', label: 'Winning' },
      { key: 'drawing', label: 'Drawing' },
      { key: 'losing', label: 'Losing' },
    ],
  },
  caveats: [
    'Small sample: losing (60 min) is under 180 minutes, so its per-90 figures can swing on a single action.',
  ],
});

const dashboard: Dashboard = {
  view: 'player',
  charts: [card],
  failed_charts: [],
  has_data: true,
  period: null,
  period_applied_to: 0,
  period_scopes: ['snapshot'],
};

describe('game state card on the profile', () => {
  it('shows the three states as columns, with the small-sample caveat beside the table', () => {
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <ProfileCards playerId={7} comp="2/27" dataVersion="dv1" initialDashboard={dashboard} />
      </QueryClientProvider>,
    );
    const slot = screen.getByTestId('card-game_state');
    expect(slot).toHaveAttribute('data-state', 'ready');
    for (const name of ['Winning', 'Drawing', 'Losing'])
      expect(within(slot).getByText(name)).toBeInTheDocument();
    expect(within(slot).getByText('Non-penalty shots (per 90)')).toBeInTheDocument();
    expect(within(slot).getByText(/Small sample: losing \(60 min\)/)).toBeInTheDocument();
    const [, minutes, shots] = within(slot).getAllByRole('row');
    expect(
      within(minutes!)
        .getAllByRole('cell')
        .map((c) => c.textContent),
    ).toEqual(['Minutes in state', '500', '900', '60']);
    expect(
      within(shots!)
        .getAllByRole('cell')
        .map((c) => c.textContent),
    ).toEqual(['Non-penalty shots (per 90)', '1.20', '2.00', '–']);
  });
});
