import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Dashboard } from '@scoutlens/shared';
import { NuqsTestingAdapter, type OnUrlUpdateFunction } from 'nuqs/adapters/testing';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '@/lib/api';
import { makeCard, makePage, makeRow } from '@/test/factories';
import { CompareView } from './CompareView';
import { MetricTable, readMetricTable, readComparedPlayers } from './MetricTable';
import { PlayerPicker } from './PlayerPicker';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const PLAYERS = [
  { player_id: 1, name: 'Ada Striker', team_name: 'A FC', comp_season: '2/27', position_group: 'ST', minutes: 1800 },
  { player_id: 2, name: 'Bo Winger', team_name: 'B FC', comp_season: '2/27', position_group: 'AM_W', minutes: 1500 },
];

function metricCard(overrides: Partial<ReturnType<typeof makeCard>> = {}) {
  return makeCard({
    id: 'metric_table',
    title: 'Metric comparison',
    type: 'table',
    meta: { players: PLAYERS },
    rows: [
      {
        metric_id: 'npxg_per90',
        label: 'npxG / 90',
        unit: '',
        kind: 'per90',
        polarity: 'higher_better',
        key: true,
        leader_player_id: 1,
        values: [
          { player_id: 1, value: 0.55, percentile: 91 },
          { player_id: 2, value: 0.31, percentile: 72 },
        ],
      },
      {
        metric_id: 'pass_pct',
        label: 'Pass completion',
        unit: '%',
        kind: 'rate',
        polarity: 'higher_better',
        key: false,
        leader_player_id: null,
        values: [
          { player_id: 1, value: 78.25, percentile: null },
          { player_id: 2, value: null, percentile: null },
        ],
      },
    ],
    ...overrides,
  });
}

function dashboard(over: Partial<Dashboard> = {}): Dashboard {
  const radar = makeCard({
    id: 'radar_overlay',
    title: 'Radar comparison',
    type: 'radar',
    labels: ['npxG / 90', 'xA / 90', 'Dribbles / 90'],
    series: [
      { name: 'Ada Striker', player_id: 1, values: [91, 60, 40] },
      { name: 'Bo Winger', player_id: 2, values: [72, 80, 85] },
    ],
    meta: { players: PLAYERS },
    caveats: ['These players are in different position groups. Percentiles are each against their own group.'],
  });
  const shots = makeCard({
    id: 'shot_maps',
    title: 'Shot maps',
    type: 'shot_map',
    series: [
      { name: 'Ada Striker', player_id: 1, shots: 2, shown: 2, goals: 1, xg: 0.4 },
      { name: 'Bo Winger', player_id: 2, shots: 0, shown: 0, goals: 0, xg: null },
    ],
    rows: [
      { player_id: 1, event_id: 'a', minute: 10, x: 105, y: 40, xg: 0.3, outcome: 'Goal', is_goal: true },
      { player_id: 1, event_id: 'b', minute: 50, x: 100, y: 30, xg: 0.1, outcome: 'Saved', is_goal: false },
    ],
    meta: { players: PLAYERS },
  });
  return { view: 'compare', charts: [radar, metricCard(), shots], failed_charts: [], has_data: true, period: null, period_applied_to: 0, period_scopes: ['snapshot'], ...over };
}

function wrap(ui: ReactNode, opts: { searchParams?: string; onUrlUpdate?: OnUrlUpdateFunction } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <NuqsTestingAdapter searchParams={opts.searchParams ?? ''} onUrlUpdate={opts.onUrlUpdate}>
      <QueryClientProvider client={client}>{ui}</QueryClientProvider>
    </NuqsTestingAdapter>,
  );
}

beforeEach(() => vi.restoreAllMocks());

describe('MetricTable', () => {
  it('aligns cells to the players, marks the leader in words and states missing values', () => {
    const card = metricCard();
    expect(readComparedPlayers(card).map((p) => p.name)).toEqual(['Ada Striker', 'Bo Winger']);
    const rows = readMetricTable(card, readComparedPlayers(card));
    expect(rows[0]?.leaderPlayerId).toBe(1);
    expect(rows[1]?.cells.map((c) => c.value)).toEqual([78.25, null]);

    render(<MetricTable card={card} />);
    const [first, second] = screen.getAllByTestId('metric-row');
    expect(within(first!).getByText('best')).toBeInTheDocument();
    expect(within(first!).getByText('0.55')).toBeInTheDocument();
    expect(within(first!).getByText('91th pct')).toBeInTheDocument();
    expect(within(second!).queryByText('best')).toBeNull();
    expect(within(second!).getByText('78.3%')).toBeInTheDocument();
    expect(within(second!).getByText('n/a')).toBeInTheDocument();
  });

  it('drops a malformed row instead of throwing', () => {
    const card = metricCard({ rows: [{ label: 'no id' }, ...metricCard().rows] });
    expect(readMetricTable(card, readComparedPlayers(card))).toHaveLength(2);
  });
});

describe('PlayerPicker', () => {
  it('searches after two letters, leaves out players already picked and reports the pick', async () => {
    const search = vi
      .spyOn(api, 'fetchPlayerSearch')
      .mockResolvedValue(makePage([makeRow(1, 'Ada Striker'), makeRow(2, 'Ada Winger')]));
    const onPick = vi.fn();
    wrap(<PlayerPicker excludeIds={[1]} max={3} dataVersion="v1" onPick={onPick} />);
    const box = screen.getByRole('combobox', { name: /add a player/i });

    await userEvent.type(box, 'A');
    expect(search).not.toHaveBeenCalled();
    await userEvent.type(box, 'da');
    const options = await screen.findAllByRole('option');
    expect(options).toHaveLength(1);
    expect(options[0]).toHaveTextContent('Ada Winger');
    expect(search).toHaveBeenCalledWith(expect.objectContaining({ q: 'Ada' }));

    await userEvent.click(options[0]!);
    expect(onPick).toHaveBeenCalledWith({ playerId: 2, name: 'Ada Winger' });
  });

  it('says so when nothing matches, and picks with the keyboard', async () => {
    const search = vi.spyOn(api, 'fetchPlayerSearch').mockResolvedValueOnce(makePage([]));
    wrap(<PlayerPicker excludeIds={[]} max={3} dataVersion="v2" onPick={vi.fn()} />);
    await userEvent.type(screen.getByRole('combobox'), 'zzz');
    expect(await screen.findByText('No players match "zzz".')).toBeInTheDocument();

    search.mockResolvedValue(makePage([makeRow(9, 'Cy Keeper')]));
    const onPick = vi.fn();
    wrap(<PlayerPicker excludeIds={[]} max={3} dataVersion="v3" onPick={onPick} />);
    const box = screen.getAllByRole('combobox')[1]!;
    await userEvent.type(box, 'Cy');
    await screen.findByRole('option');
    await userEvent.keyboard('{Enter}');
    expect(onPick).toHaveBeenCalledWith({ playerId: 9, name: 'Cy Keeper' });
  });

  it('is disabled with the reason once the maximum is reached', () => {
    wrap(<PlayerPicker excludeIds={[1, 2, 3]} max={3} dataVersion="v1" onPick={vi.fn()} />);
    expect(screen.getByRole('combobox')).toBeDisabled();
    expect(screen.getByText(/most the radar can show/)).toBeInTheDocument();
  });
});

describe('CompareView', () => {
  it('prompts for two players when there are fewer', () => {
    const fetch = vi.spyOn(api, 'fetchCompare');
    wrap(<CompareView dataVersion="v1" initialNames={{ 1: 'Ada Striker' }} initialDashboard={null} />, { searchParams: '?ids=1' });
    expect(screen.getByText(/Add at least one more/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Ada Striker/ })).toHaveAttribute('href', '/players/1');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('renders the three cards from the server dashboard, with the mixed-position caveat on the radar', () => {
    const fetch = vi.spyOn(api, 'fetchCompare');
    wrap(<CompareView dataVersion="v1" initialNames={{}} initialDashboard={dashboard()} />, { searchParams: '?ids=1,2' });
    expect(fetch).not.toHaveBeenCalled();
    expect(screen.getByRole('img', { name: /Radar comparison/ })).toBeInTheDocument();
    const radar = screen.getByTestId('card-radar_overlay');
    expect(within(radar).getByText(/different position groups/)).toBeInTheDocument();
    expect(screen.getAllByTestId('metric-row')).toHaveLength(2);
    expect(screen.getAllByTestId('shot-map-player')).toHaveLength(2);
    // Chip names come from the dashboard when the server did not resolve them.
    expect(screen.getByRole('link', { name: /Bo Winger/ })).toBeInTheDocument();
  });

  it('keeps working cards when one fails and retries only through the shared request', async () => {
    const fetch = vi.spyOn(api, 'fetchCompare').mockResolvedValue(dashboard());
    wrap(
      <CompareView dataVersion="v1" initialNames={{}} initialDashboard={dashboard({ failed_charts: ['shot_maps'], charts: dashboard().charts.slice(0, 2) })} />,
      { searchParams: '?ids=1,2' },
    );
    const failed = screen.getByTestId('card-shot_maps');
    expect(failed).toHaveAttribute('data-state', 'failed');
    expect(screen.getByTestId('card-metric_table')).toHaveAttribute('data-state', 'ready');
    await userEvent.click(within(failed).getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(screen.getByTestId('card-shot_maps')).toHaveAttribute('data-state', 'ready'));
    expect(fetch).toHaveBeenCalledWith([1, 2], undefined);
  });

  it('shows an error state when the comparison cannot load', async () => {
    vi.spyOn(api, 'fetchCompare').mockRejectedValue(new api.ApiError('nope', 404));
    wrap(<CompareView dataVersion="v1" initialNames={{}} initialDashboard={null} />, { searchParams: '?ids=1,2' });
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be loaded');
  });

  it('removing a player updates the URL ids', async () => {
    const onUrlUpdate = vi.fn();
    vi.spyOn(api, 'fetchCompare').mockResolvedValue(dashboard());
    wrap(<CompareView dataVersion="v1" initialNames={{ 1: 'Ada Striker', 2: 'Bo Winger' }} initialDashboard={dashboard()} />, {
      searchParams: '?ids=1,2',
      onUrlUpdate,
    });
    await userEvent.click(screen.getByRole('button', { name: 'Remove Bo Winger' }));
    await waitFor(() => expect(onUrlUpdate).toHaveBeenCalled());
    expect(onUrlUpdate.mock.calls.at(-1)?.[0].searchParams.get('ids')).toBe('1');
  });
});
