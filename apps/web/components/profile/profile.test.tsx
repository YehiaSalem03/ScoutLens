import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Dashboard } from '@scoutlens/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveCard } from '@/hooks/resolveCard';
import { makeCard } from '@/test/factories';
import { HighlightCards, readHighlights } from './HighlightCards';
import { ProfileCards } from './ProfileCards';

/** jsdom has no IntersectionObserver; nothing here scrolls into view. */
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

const fetchPitchCard = vi.fn();
const fetchPlayerDashboard = vi.fn();
vi.mock('@/lib/api', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  fetchPitchCard: (...a: unknown[]) => fetchPitchCard(...a),
  fetchPlayerDashboard: (...a: unknown[]) => fetchPlayerDashboard(...a),
}));

function dashboard(over: Partial<Dashboard> = {}): Dashboard {
  const charts = [
    makeCard({
      id: 'rating',
      title: 'Rating',
      type: 'table',
      has_data: false,
      empty_reason: 'Ratings cover centre-backs and midfielders only.',
    }),
    makeCard({
      id: 'radar',
      title: 'Season radar',
      type: 'radar',
      labels: ['A', 'B', 'C'],
      series: [{ name: 'P', values: [1, 2, 3] }],
    }),
    makeCard({
      id: 'form_trend',
      title: 'Form trend',
      type: 'line',
      has_data: false,
      empty_reason: 'Fewer than 10 matches.',
    }),
    makeCard({
      id: 'key_metrics_table',
      title: 'Key metrics',
      type: 'table',
      rows: [
        {
          metric_id: 'm',
          label: 'npxG / 90',
          percentile: 80,
          per90: 0.4,
          total: 8,
          unit: '',
          kind: 'per90',
        },
      ],
    }),
    makeCard({
      id: 'similar_preview',
      title: 'Similar players',
      type: 'table',
      has_data: false,
      empty_reason: 'Not available yet.',
    }),
  ];
  return {
    view: 'player',
    charts,
    failed_charts: [],
    has_data: true,
    period: null,
    period_applied_to: 0,
    period_scopes: ['snapshot'],
    ...over,
  };
}

function renderCards(initial: Dashboard | null) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ProfileCards playerId={7} comp="2/27" dataVersion="dv1" initialDashboard={initial} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  fetchPitchCard.mockReset();
  fetchPlayerDashboard.mockReset();
});

describe('resolveCard', () => {
  it('tells ready, failed and missing apart', () => {
    const d = dashboard({ charts: [makeCard({ id: 'radar' })], failed_charts: ['form_trend'] });
    expect(resolveCard(d, 'radar').state).toBe('ready');
    expect(resolveCard(d, 'form_trend').state).toBe('failed');
    expect(resolveCard(d, 'key_metrics_table').state).toBe('missing');
    expect(resolveCard(undefined, 'radar').state).toBe('loading');
  });
});

describe('HighlightCards', () => {
  it('lists strengths and weaknesses with the evidence link', () => {
    const card = makeCard({
      id: 'highlights',
      kpis: [
        {
          metric_id: 'a',
          label: 'Goals',
          percentile: 95,
          per90: 0.5,
          unit: 'goals',
          direction: 'strength',
        },
        {
          metric_id: 'b',
          label: 'Tackles',
          percentile: 8,
          per90: null,
          unit: '',
          direction: 'weakness',
        },
        { label: 'broken' },
      ],
    });
    expect(readHighlights(card)).toHaveLength(2);
    render(<HighlightCards card={card} failed={false} />);
    expect(screen.getByRole('heading', { name: 'Strengths' })).toBeInTheDocument();
    expect(screen.getByRole('meter', { name: 'Tackles' })).toHaveAttribute('aria-valuenow', '8');
    expect(screen.getByRole('link', { name: 'See evidence' })).toHaveAttribute(
      'href',
      '#card-key_metrics_table',
    );
  });
  it('explains an empty card with the API reason', () => {
    render(
      <HighlightCards
        card={makeCard({ id: 'highlights', has_data: false, empty_reason: 'Pool has 3 players.' })}
        failed={false}
      />,
    );
    expect(screen.getByRole('status')).toHaveTextContent('Pool has 3 players.');
  });
  it('shows an alert when the card failed', () => {
    render(<HighlightCards card={null} failed />);
    expect(screen.getByRole('alert')).toHaveTextContent('could not be built');
  });
});

describe('ProfileCards', () => {
  it('leads with a rating and puts the reason for none below the key stats', () => {
    const order = () =>
      screen.getAllByTestId(/^card-(rating|radar|key_metrics_table)$/).map((e) => e.dataset.testid);
    const view = renderCards(dashboard());
    expect(order()).toEqual(['card-radar', 'card-key_metrics_table', 'card-rating']);
    expect(screen.getByTestId('card-rating')).toHaveTextContent(
      'Ratings cover centre-backs and midfielders only.',
    );
    view.unmount();
    const rated = dashboard();
    rated.charts = rated.charts.map((c) =>
      c.id === 'rating'
        ? makeCard({
            id: 'rating',
            title: 'Rating',
            type: 'table',
            kpis: [{ rating_group: 'CB', label: 'Centre-back', score: 70, rank: 2, parts: [] }],
          })
        : c,
    );
    renderCards(rated);
    expect(order()).toEqual(['card-rating', 'card-radar', 'card-key_metrics_table']);
  });

  it('renders each card in its own state: ready, empty with reason', async () => {
    const user = userEvent.setup();
    fetchPitchCard.mockResolvedValue(
      makeCard({
        id: 'shot_map',
        title: 'Shot map',
        type: 'shot_map',
        has_data: false,
        empty_reason: 'No shots.',
      }),
    );
    renderCards(dashboard());
    expect(screen.getByTestId('card-radar')).toHaveAttribute('data-state', 'ready');
    expect(within(screen.getByTestId('card-form_trend')).getByRole('status')).toHaveTextContent(
      'Fewer than 10 matches.',
    );
    expect(
      within(screen.getByTestId('card-key_metrics_table')).getByRole('meter', {
        name: 'npxG / 90',
      }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Pitch maps' }));
    await waitFor(() =>
      expect(within(screen.getByTestId('card-shot_map')).getByRole('status')).toHaveTextContent(
        'No shots.',
      ),
    );
  });

  it('isolates a card the server reported as failed and retries the dashboard', async () => {
    const user = userEvent.setup();
    fetchPitchCard.mockResolvedValue(
      makeCard({
        id: 'shot_map',
        title: 'Shot map',
        type: 'shot_map',
        has_data: false,
        empty_reason: 'No shots.',
      }),
    );
    const broken = dashboard();
    broken.charts = broken.charts.filter((c) => c.id !== 'radar');
    broken.failed_charts = ['radar'];
    fetchPlayerDashboard.mockResolvedValue(dashboard());
    renderCards(broken);
    const radar = screen.getByTestId('card-radar');
    expect(radar).toHaveAttribute('data-state', 'failed');
    // Neighbours are untouched.
    expect(screen.getByTestId('card-key_metrics_table')).toHaveAttribute('data-state', 'ready');
    await user.click(within(radar).getByRole('button', { name: 'Try again' }));
    await waitFor(() =>
      expect(screen.getByTestId('card-radar')).toHaveAttribute('data-state', 'ready'),
    );
  });

  it('shows a per-card error when the dashboard request fails entirely', async () => {
    fetchPlayerDashboard.mockRejectedValue(new Error('down'));
    fetchPitchCard.mockResolvedValue(
      makeCard({ id: 'shot_map', type: 'shot_map', has_data: false, empty_reason: 'No shots.' }),
    );
    renderCards(null);
    await waitFor(() =>
      expect(screen.getByTestId('card-radar')).toHaveAttribute('data-state', 'failed'),
    );
    expect(screen.getByTestId('card-form_trend')).toHaveAttribute('data-state', 'failed');
  });

  it('fetches a pitch tab only when it is opened', async () => {
    const user = userEvent.setup();
    fetchPitchCard.mockImplementation(async (_id: number, kind: string) =>
      makeCard({
        id: `${kind}_card`,
        title: kind,
        type: 'shot_map',
        has_data: false,
        empty_reason: `empty ${kind}`,
      }),
    );
    renderCards(dashboard());
    expect(fetchPitchCard).not.toHaveBeenCalled();
    await user.click(screen.getByRole('tab', { name: 'Pitch maps' }));
    await waitFor(() => expect(fetchPitchCard).toHaveBeenCalledTimes(1));
    expect(fetchPitchCard.mock.calls[0]?.[1]).toBe('shots');
    await user.click(screen.getByRole('tab', { name: 'Passes' }));
    await waitFor(() => expect(fetchPitchCard).toHaveBeenCalledTimes(2));
    expect(fetchPitchCard.mock.calls[1]?.[1]).toBe('passes');
    expect(screen.getByRole('tab', { name: 'Passes' })).toHaveAttribute('aria-selected', 'true');
  });

  it('shows an isolated error and retry when a pitch card request fails', async () => {
    const user = userEvent.setup();
    fetchPitchCard.mockRejectedValueOnce(new Error('boom'));
    fetchPitchCard.mockResolvedValue(
      makeCard({
        id: 'shot_map',
        title: 'Shot map',
        type: 'shot_map',
        has_data: false,
        empty_reason: 'No shots.',
      }),
    );
    renderCards(dashboard());
    await user.click(screen.getByRole('tab', { name: 'Pitch maps' }));
    const panel = await screen.findByRole('tabpanel', { name: 'Shots' });
    await waitFor(() => expect(within(panel).getByRole('alert')).toBeInTheDocument());
    expect(screen.getByRole('tab', { name: 'Overview' })).toBeInTheDocument();
    await user.click(within(panel).getByRole('button', { name: 'Try again' }));
    await waitFor(() =>
      expect(
        within(screen.getByRole('tabpanel', { name: 'Shots' })).getByRole('status'),
      ).toHaveTextContent('No shots.'),
    );
  });

  it('keeps similar players and the report link on their own tabs', async () => {
    const user = userEvent.setup();
    renderCards(dashboard());
    expect(screen.queryByTestId('card-similar_preview')).not.toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Similar' }));
    expect(screen.getByTestId('card-similar_preview')).toHaveAttribute('data-state', 'ready');
    expect(screen.getByRole('link', { name: 'See all similar players' })).toHaveAttribute(
      'href',
      '/players/7/similar?comp=2%2F27',
    );
    await user.click(screen.getByRole('tab', { name: 'Report' }));
    expect(screen.getByRole('link', { name: 'Print report' })).toHaveAttribute(
      'href',
      '/players/7/report?comp=2%2F27',
    );
  });
});
