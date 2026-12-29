import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Dashboard } from '@scoutlens/shared';
import { NuqsTestingAdapter, type OnUrlUpdateFunction } from 'nuqs/adapters/testing';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { closeDemo, startDemo } from '@/components/demo/demo-store';
import * as api from '@/lib/api';
import { makeCard, makePage, makeRow } from '@/test/factories';
import { CompareView } from './CompareView';
import { METRICS_CATALOG } from '@scoutlens/shared';
import { categoryOf } from './metric-categories';
import {
  barWidth,
  countLeads,
  groupByCategory,
  MetricTable,
  readMetricTable,
  readComparedPlayers,
} from './MetricTable';
import { PlayerPicker } from './PlayerPicker';
import { ShotMaps } from './ShotMaps';
import { Suggestions } from './Suggestions';
import { ContextCard, contextFacts, readContexts, smallSampleNote } from './ContextCard';
import { VerdictBlock } from './VerdictBlock';
import { buildSuggestions } from './pairings';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const PLAYERS = [
  {
    player_id: 1,
    name: 'Ada Striker',
    team_name: 'A FC',
    comp_season: '2/27',
    position_group: 'ST',
    role_label: 'Poacher',
    minutes: 1800,
  },
  {
    player_id: 2,
    name: 'Bo Winger',
    team_name: 'B FC',
    comp_season: '2/27',
    position_group: 'AM_W',
    minutes: 1500,
  },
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
    caveats: [
      'These players are in different position groups. Percentiles are each against their own group.',
    ],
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
      {
        player_id: 1,
        event_id: 'a',
        minute: 10,
        x: 105,
        y: 40,
        xg: 0.3,
        outcome: 'Goal',
        is_goal: true,
      },
      {
        player_id: 1,
        event_id: 'b',
        minute: 50,
        x: 100,
        y: 30,
        xg: 0.1,
        outcome: 'Saved',
        is_goal: false,
      },
    ],
    meta: { players: PLAYERS },
  });
  return {
    view: 'compare',
    charts: [radar, metricCard(), shots],
    failed_charts: [],
    has_data: true,
    period: null,
    period_applied_to: 0,
    period_scopes: ['snapshot'],
    ...over,
  };
}

function wrap(
  ui: ReactNode,
  opts: { searchParams?: string; onUrlUpdate?: OnUrlUpdateFunction } = {},
) {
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
    expect(within(first!).getByText('best')).toHaveAttribute(
      'title',
      'Best of these players on this metric',
    );
    expect(within(first!).getByText('0.55')).toBeInTheDocument();
    expect(within(first!).getByText('91st pct')).toBeInTheDocument();
    expect(within(second!).queryByText('best')).toBeNull();
    expect(within(second!).getByText('78.3%')).toBeInTheDocument();
    expect(within(second!).getByText('n/a')).toBeInTheDocument();
  });

  it('drops a malformed row instead of throwing', () => {
    const card = metricCard({ rows: [{ label: 'no id' }, ...metricCard().rows] });
    expect(readMetricTable(card, readComparedPlayers(card))).toHaveLength(2);
  });
});

describe('speed on the ball in the table', () => {
  it('shows percentiles only, each with its own pool, among the progression rows', () => {
    const value = (player_id: number, percentile: number) => ({
      player_id,
      value: percentile,
      percentile,
      pool_label: '64 midfielders',
    });
    const card = metricCard({
      rows: [
        {
          metric_id: 'speed_on_ball',
          label: 'Speed on the ball',
          unit: 'percentile',
          kind: 'percentile',
          polarity: 'higher_better',
          key: false,
          leader_player_id: 1,
          values: [value(1, 91.4), value(2, 57)],
        },
      ],
    });
    const [row] = readMetricTable(card, readComparedPlayers(card));
    expect(row!.cells.map((c) => barWidth(row!, c.value, c.percentile))).toEqual([91.4, 57]);
    render(<MetricTable card={card} />);
    const progression = screen.getByRole('region', { name: 'Progression and possession' });
    expect(progression).toHaveTextContent('91st');
    expect(progression).toHaveTextContent('57th');
    expect(progression).toHaveTextContent('91stpercentile');
    // "91st of 64 midfielders" would read as a place past the end.
    expect(progression).not.toHaveTextContent('of 64');
  });
});

describe('metric categories and leaders', () => {
  it('puts every catalog metric in a named category', () => {
    for (const m of METRICS_CATALOG) expect(categoryOf(m.id), m.id).not.toBe('other');
    expect(categoryOf('not_a_metric')).toBe('other');
  });

  it('groups rows by category in a fixed order, with paired bars and a leader mark', () => {
    const card = metricCard({
      rows: [
        {
          metric_id: 'tackles_won',
          label: 'Tackles won',
          unit: '',
          kind: 'per90',
          polarity: 'higher_better',
          key: false,
          leader_player_id: 2,
          values: [
            { player_id: 1, value: 1, percentile: 40 },
            { player_id: 2, value: 2, percentile: 80 },
          ],
        },
        {
          metric_id: 'fouls_committed',
          label: 'Fouls committed',
          unit: '',
          kind: 'per90',
          polarity: 'lower_better',
          key: false,
          leader_player_id: 1,
          values: [
            { player_id: 1, value: 0.5, percentile: 70 },
            { player_id: 2, value: 1.5, percentile: 20 },
          ],
        },
        {
          metric_id: 'npxg',
          label: 'Non-penalty xG',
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
      ],
    });
    const players = readComparedPlayers(card);
    const rows = readMetricTable(card, players);
    expect(groupByCategory(rows).map((g) => g.category)).toEqual(['shooting', 'defending']);
    expect(countLeads(rows, players)).toEqual([
      { playerId: 1, leads: 2 },
      { playerId: 2, leads: 1 },
    ]);

    render(<MetricTable card={card} />);
    expect(screen.getByRole('region', { name: 'Shooting' })).toBeInTheDocument();
    expect(screen.getByText('(lower is better)')).toBeInTheDocument();
    // Every leader carries the word as well as the colour.
    expect(screen.getAllByText('best')).toHaveLength(3);
  });

  it('shows leads per player card and a takeaway in the hero', () => {
    wrap(
      <CompareView
        dataVersion="v1"
        initialNames={{ 1: 'Ada Striker', 2: 'Bo Winger' }}
        initialDashboard={dashboard()}
      />,
      { searchParams: '?ids=1,2' },
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Compare players' })).toBeInTheDocument();
    expect(
      screen.getByText('Ada Striker leads on 1 of 2, Bo Winger leads on 0 of 2 metrics.'),
    ).toBeInTheDocument();
    expect(screen.getAllByText('Leads 1 of 2 metrics')).toHaveLength(1);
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
    wrap(
      <CompareView dataVersion="v1" initialNames={{ 1: 'Ada Striker' }} initialDashboard={null} />,
      { searchParams: '?ids=1' },
    );
    expect(screen.getByText(/Add at least one more/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Ada Striker/ })).toHaveAttribute('href', '/players/1');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('renders the three cards from the server dashboard, with the mixed-position caveat on the radar', () => {
    const fetch = vi.spyOn(api, 'fetchCompare');
    wrap(<CompareView dataVersion="v1" initialNames={{}} initialDashboard={dashboard()} />, {
      searchParams: '?ids=1,2',
    });
    expect(fetch).not.toHaveBeenCalled();
    expect(screen.getByRole('img', { name: /Radar comparison/ })).toBeInTheDocument();
    const radar = screen.getByTestId('card-radar_overlay');
    expect(within(radar).getByText(/different position groups/)).toBeInTheDocument();
    expect(screen.getAllByTestId('metric-row')).toHaveLength(2);
    expect(screen.getAllByTestId('shot-map-player')).toHaveLength(2);
    // Chip names come from the dashboard when the server did not resolve them.
    expect(screen.getByRole('link', { name: /Bo Winger/ })).toBeInTheDocument();
  });

  it('puts the 6 against 8 notice above the figures, and none without one', () => {
    const notice = 'Ada plays as a holding midfielder (6). They do different jobs.';
    const view = wrap(
      <CompareView dataVersion="v1" initialNames={{}} initialDashboard={dashboard()} />,
      { searchParams: '?ids=1,2' },
    );
    expect(screen.queryByTestId('role-notice')).toBeNull();
    view.unmount();
    const data = dashboard();
    data.charts = data.charts.map((c) => ({ ...c, meta: { ...c.meta, role_notice: notice } }));
    wrap(<CompareView dataVersion="v2" initialNames={{}} initialDashboard={data} />, {
      searchParams: '?ids=1,2',
    });
    const note = screen.getByTestId('role-notice');
    expect(note).toHaveTextContent(notice);
    expect(
      note.compareDocumentPosition(screen.getAllByTestId('compare-chip')[0]!) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('dims the other radar overlays while a player card is hovered or focused, and clears on leave', async () => {
    const user = userEvent.setup();
    wrap(<CompareView dataVersion="v1" initialNames={{}} initialDashboard={dashboard()} />, {
      searchParams: '?ids=1,2',
    });
    const radar = screen.getByTestId('card-radar_overlay');
    const opacities = () =>
      Array.from(radar.querySelectorAll('svg > g[style]')).map(
        (g) => (g as SVGElement).style.opacity,
      );
    expect(opacities().length).toBeGreaterThan(0);
    expect(opacities().every((o) => o === '1')).toBe(true);

    const [first, second] = screen.getAllByTestId('compare-chip');
    // Hover the second player: the first overlay (polygon and dots) fades.
    await user.hover(second!);
    expect(opacities()).toEqual(['0.25', '1', '0.25', '1']);
    await user.unhover(second!);
    expect(opacities().every((o) => o === '1')).toBe(true);

    // Keyboard focus does the same, moving to the next card swaps it, and leaving the cards clears it.
    await user.click(within(first!).getByRole('link'));
    expect(opacities()).toEqual(['1', '0.25', '1', '0.25']);
    await user.tab(); // the first card's remove button: still inside the same card
    expect(opacities()).toEqual(['1', '0.25', '1', '0.25']);
    await user.tab(); // into the second card
    expect(opacities()).toEqual(['0.25', '1', '0.25', '1']);
    await user.click(document.body);
    expect(opacities().every((o) => o === '1')).toBe(true);
  });

  it('keeps the card names, links and remove buttons as they were', () => {
    wrap(<CompareView dataVersion="v1" initialNames={{}} initialDashboard={dashboard()} />, {
      searchParams: '?ids=1,2',
    });
    expect(screen.getAllByTestId('compare-chip')).toHaveLength(2);
    expect(screen.getByRole('button', { name: /Remove Ada Striker/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Bo Winger/ })).toHaveAttribute('href', '/players/2');
  });

  it("shows each player's role as a chip when one is assigned", () => {
    wrap(<CompareView dataVersion="v1" initialNames={{}} initialDashboard={dashboard()} />, {
      searchParams: '?ids=1,2',
    });
    const chips = screen.getAllByTestId('compare-chip');
    expect(within(chips[0]!).getByText('Poacher')).toBeInTheDocument();
    expect(within(chips[1]!).queryByText('Poacher')).toBeNull();
  });

  it("asks for the cards' commentary on the compare view with every id", async () => {
    const narrate = vi.spyOn(api, 'fetchNarration').mockRejectedValue(new Error('off'));
    wrap(<CompareView dataVersion="v1" initialNames={{}} initialDashboard={dashboard()} />, {
      searchParams: '?ids=1,2&comp=2/27',
    });
    await waitFor(() =>
      expect(narrate).toHaveBeenCalledWith(
        expect.objectContaining({ view: 'compare', id: 1, ids: '1,2', comp: '2/27' }),
        'metric_table',
      ),
    );
    expect(narrate.mock.calls.map((c) => c[1])).not.toContain('shot_maps');
  });

  it('asks for no commentary while the demo runs', async () => {
    const narrate = vi.spyOn(api, 'fetchNarration').mockRejectedValue(new Error('off'));
    const stop = { id: 'compare', href: '/compare', target: 'compare', seconds: 1, facts: {} };
    startDemo({ route: 'scout', stops: [{ ...stop, act: 'press' }] });
    wrap(<CompareView dataVersion="v1" initialNames={{}} initialDashboard={dashboard()} />, {
      searchParams: '?ids=1,2',
    });
    await screen.findAllByTestId('compare-chip');
    expect(narrate).not.toHaveBeenCalled();
    // Closing the demo gives the cards their commentary back.
    act(() => closeDemo());
    await waitFor(() => expect(narrate).toHaveBeenCalled());
  });

  it('keeps working cards when one fails and retries only through the shared request', async () => {
    const fetch = vi.spyOn(api, 'fetchCompare').mockResolvedValue(dashboard());
    wrap(
      <CompareView
        dataVersion="v1"
        initialNames={{}}
        initialDashboard={dashboard({
          failed_charts: ['shot_maps'],
          charts: dashboard().charts.slice(0, 2),
        })}
      />,
      { searchParams: '?ids=1,2' },
    );
    const failed = screen.getByTestId('card-shot_maps');
    expect(failed).toHaveAttribute('data-state', 'failed');
    expect(screen.getByTestId('card-metric_table')).toHaveAttribute('data-state', 'ready');
    await userEvent.click(within(failed).getByRole('button', { name: 'Try again' }));
    await waitFor(() =>
      expect(screen.getByTestId('card-shot_maps')).toHaveAttribute('data-state', 'ready'),
    );
    expect(fetch).toHaveBeenCalledWith([1, 2], undefined);
  });

  it('shows an error state when the comparison cannot load', async () => {
    vi.spyOn(api, 'fetchCompare').mockRejectedValue(new api.ApiError('nope', 404));
    wrap(<CompareView dataVersion="v1" initialNames={{}} initialDashboard={null} />, {
      searchParams: '?ids=1,2',
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be loaded');
  });

  it('removing a player updates the URL ids', async () => {
    const onUrlUpdate = vi.fn();
    vi.spyOn(api, 'fetchCompare').mockResolvedValue(dashboard());
    wrap(
      <CompareView
        dataVersion="v1"
        initialNames={{ 1: 'Ada Striker', 2: 'Bo Winger' }}
        initialDashboard={dashboard()}
      />,
      {
        searchParams: '?ids=1,2',
        onUrlUpdate,
      },
    );
    await userEvent.click(screen.getByRole('button', { name: 'Remove Bo Winger' }));
    await waitFor(() => expect(onUrlUpdate).toHaveBeenCalled());
    expect(onUrlUpdate.mock.calls.at(-1)?.[0].searchParams.get('ids')).toBe('1');
  });
});

describe('compare suggestions', () => {
  const rows = (ids: number[]) => ids.map((id) => makeRow(id, `Player ${id}`));

  it('builds one comparison per position group from its top rows, one row per player', () => {
    const out = buildSuggestions(
      [
        { group: 'ST', rows: [...rows([1, 2, 2, 3, 4])] },
        { group: 'AM_W', rows: rows([5]) },
        { group: 'DM_CM', rows: rows([6, 7]) },
      ],
      '2/27',
    );
    // A group with a single player cannot be compared, so it is left out.
    expect(out.map((s) => s.group)).toEqual(['ST', 'DM_CM']);
    expect(out[0]?.players.map((p) => p.playerId)).toEqual([1, 2, 3]);
    expect(out[0]?.href).toBe('/compare?ids=1,2,3&comp=2%2F27');
    expect(out[1]?.href).toBe('/compare?ids=6,7&comp=2%2F27');
  });

  it('offers the suggestions on an empty screen, as links with the players named', () => {
    const suggestions = buildSuggestions([{ group: 'ST', rows: rows([1, 2, 3]) }]);
    wrap(
      <CompareView
        dataVersion="v1"
        initialNames={{}}
        initialDashboard={null}
        suggestions={<Suggestions suggestions={suggestions} />}
      />,
    );
    const link = screen.getByRole('link', { name: 'Compare Player 1, Player 2, Player 3' });
    expect(link).toHaveAttribute('href', '/compare?ids=1,2,3');
    expect(screen.getByRole('heading', { name: 'Or start with one of these' })).toBeInTheDocument();
  });

  it('does not offer them once a player is picked', () => {
    wrap(
      <CompareView
        dataVersion="v1"
        initialNames={{ 1: 'Ada Striker' }}
        initialDashboard={null}
        suggestions={
          <Suggestions suggestions={buildSuggestions([{ group: 'ST', rows: rows([1, 2, 3]) }])} />
        }
      />,
      { searchParams: '?ids=1' },
    );
    expect(screen.queryByTestId('compare-suggestion')).toBeNull();
  });
});

describe('lower-is-better bars', () => {
  it('draws the percentile so the best has the longest bar, and falls back to the inverse figure', () => {
    const card = metricCard({
      rows: [
        {
          metric_id: 'fouls_committed',
          label: 'Fouls committed',
          unit: '',
          kind: 'per90',
          polarity: 'lower_better',
          key: false,
          leader_player_id: 1,
          values: [
            { player_id: 1, value: 0.5, percentile: 70 },
            { player_id: 2, value: 1.5, percentile: 20 },
          ],
        },
        {
          metric_id: 'dispossessed',
          label: 'Dispossessed',
          unit: '',
          kind: 'per90',
          polarity: 'lower_better',
          key: false,
          leader_player_id: 1,
          values: [
            { player_id: 1, value: 1, percentile: null },
            { player_id: 2, value: 4, percentile: null },
          ],
        },
      ],
    });
    const [fouls, dispossessed] = readMetricTable(card, readComparedPlayers(card));
    const widths = (r: NonNullable<typeof fouls>) =>
      r.cells.map((c) => barWidth(r, c.value, c.percentile));
    expect(widths(fouls!)).toEqual([70, 20]);
    expect(widths(dispossessed!)).toEqual([100, 25]);
  });

  it('keeps value-scaled bars for higher-is-better rows', () => {
    const card = metricCard();
    const [npxg] = readMetricTable(card, readComparedPlayers(card));
    expect(npxg!.cells.map((c) => barWidth(npxg!, c.value, c.percentile))).toEqual([
      100,
      expect.closeTo(56.4, 0),
    ]);
  });
});

describe('shot map headers', () => {
  it('say non-penalty and leave penalties out of the counts', () => {
    const card = dashboard().charts.find((c) => c.id === 'shot_maps')!;
    const withPenalty = {
      ...card,
      rows: [
        ...card.rows,
        {
          player_id: 1,
          event_id: 'p',
          minute: 70,
          x: 108,
          y: 40,
          xg: 0.76,
          outcome: 'Goal',
          is_goal: true,
          is_penalty: true,
        },
      ],
    };
    render(<ShotMaps card={withPenalty} />);
    expect(
      screen.getByText('Ada Striker: 2 non-penalty shots, 1 goal, 0.40 xG'),
    ).toBeInTheDocument();
    expect(screen.getByText('Bo Winger: 0 non-penalty shots, 0 goals')).toBeInTheDocument();
  });
});

describe('verdict and context', () => {
  const verdict = makeCard({
    id: 'compare_verdict',
    type: 'table',
    rows: [
      {
        player_id: 1,
        name: 'Sergio Agüero',
        best: ['Shooting (91st percentile)'],
        weakest: ['Defending (12th percentile)'],
      },
      { player_id: 2, name: 'Jamie Vardy', best: [], weakest: [] },
    ],
    meta: {
      verdict: {
        lines: ['Pick Sergio Agüero if you need a threat in front of goal.'],
        per_player: [],
      },
    },
  });

  it("renders the overall lines and each player's strongest and weakest areas", () => {
    render(<VerdictBlock card={verdict} />);
    const block = screen.getByTestId('compare-verdict');
    expect(block).toHaveTextContent('Pick Sergio Agüero if you need a threat in front of goal.');
    expect(block).toHaveTextContent('Strongest at: Shooting (91st percentile)');
    expect(block).toHaveTextContent('Weakest at: Defending (12th percentile)');
    expect(block).toHaveTextContent('Not enough ranked metrics to say.');
  });

  it('is still in the page once the dashboard loads, behind its fade-in', () => {
    wrap(
      <CompareView
        dataVersion="v1"
        initialNames={{}}
        initialDashboard={dashboard({ charts: [...dashboard().charts, verdict] })}
      />,
      { searchParams: '?ids=1,2' },
    );
    expect(screen.getByTestId('compare-verdict')).toHaveTextContent(
      'Pick Sergio Agüero if you need a threat in front of goal.',
    );
    // The fade-in is a reveal, which print and reduced motion force visible.
    expect(screen.getByTestId('compare-verdict').closest('[data-reveal]')).not.toBeNull();
  });

  const context = (over: Record<string, unknown> = {}) => ({
    apps: 15,
    starts: 13,
    team_matches: 38,
    missed: 23,
    injury_subs: 1,
    minutes_share: 0.35,
    age_at_start: 24.6,
    penalties: 0,
    npxg_share: 0.21,
    shots_share: null,
    small_sample: ['npxg'],
    small_sample_need: { npxg: 670 },
    state: { winning: { npxg: 0.4 }, drawing: { npxg: null }, losing: { npxg: 0.2 } },
    state_minutes: { winning: 300, drawing: 100, losing: 200 },
    ...over,
  });

  it('says each fact in words, with the missing reason and the small-sample flag', () => {
    const card = makeCard({
      id: 'compare_context',
      type: 'table',
      meta: {
        luck_heavy: ['goals', 'assists'],
        players: [
          { player_id: 1, name: 'Sergio Agüero', minutes: 520, context: context() },
          { player_id: 2, name: 'Jamie Vardy', context: null },
        ],
      },
    });
    const [first] = readContexts(card);
    const facts = contextFacts(first!);
    expect(facts[0]).toBe(
      'Played 15 of 38 league matches (13 starts). Missed 23, reason not in the data. Taken off injured once.',
    );
    expect(facts).toContain("Took 21% of his team's non-penalty xG.");
    expect(facts).toContain('Aged 24 at the start of the season.');
    expect(smallSampleNote(first!)).toBe(
      'Small sample: Non-penalty xG needs about 670 minutes; he has 520. Until then these can swing.',
    );

    render(<ContextCard card={card} />);
    const blocks = screen.getAllByTestId('context-player');
    expect(blocks).toHaveLength(2);
    expect(within(blocks[0]!).getByText('Winning (300 min)')).toBeInTheDocument();
    expect(blocks[1]).toHaveTextContent('No availability or team context could be read');
    // The small-sample line and the shared luck-heavy line each carry an (i).
    expect(within(blocks[0]!).getByRole('button', { name: /small sample/i })).toBeInTheDocument();
    expect(screen.getByTestId('luck-heavy')).toHaveTextContent(
      'swing a lot by luck within one season; lean on xG and xA.',
    );
    expect(
      within(screen.getByTestId('luck-heavy')).getByRole('button', { name: /luck/i }),
    ).toBeInTheDocument();
  });
});
