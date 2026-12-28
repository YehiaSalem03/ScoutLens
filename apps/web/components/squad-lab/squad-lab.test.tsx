import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NuqsTestingAdapter } from 'nuqs/adapters/testing';
import { createLoader } from 'nuqs/server';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '@/lib/api';
import type { SquadLineup, WhatIfResult } from '@/lib/api';
import {
  buildWhatIfBody,
  DEFAULT_ASSUMPTIONS,
  formatAssignment,
  parseAssignment,
  scenarioHref,
  signed,
  squadLabParsers,
} from '@/lib/squad-lab-params';
import { EMPTY_SHORTLIST } from '@/lib/storage/shortlist-schema';
import { addEntry, shortlistStore } from '@/lib/storage/shortlist-store';
import { EstimatePanel } from './EstimatePanel';
import { placeLinkRefs } from './scenario';
import { SquadLabView, type ExampleSwap } from './SquadLabView';
import { WhatIfSliders } from './WhatIfSliders';

// jsdom cannot upgrade NumberFlow's custom element (see components/motion/motion.test.tsx).
vi.mock('@number-flow/react', () => ({
  default: (props: { value: number; prefix?: string }) => {
    const Host = 'number-flow-react' as unknown as React.ElementType;
    return <Host data-value={props.value} data-prefix={props.prefix} />;
  },
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const slot = (
  slot_id: string,
  group: SquadLineup['slots'][number]['position_group'],
  player: SquadLineup['slots'][number]['player'],
) => ({
  slot_id,
  position_group: group,
  position: null,
  label: group,
  x: 50,
  y: 50,
  player,
});

const LINEUP: SquadLineup = {
  team_id: 10,
  name: 'Alpha FC',
  comp_season: '9001_1',
  matches: 38,
  formation: '4-2-3-1',
  slots: [
    slot('ST1', 'ST', {
      player_id: 5,
      name: 'Old Striker',
      nickname: null,
      minutes: 2000,
      minutes_share: 0.58,
    }),
    slot('CB1', 'CB', null),
  ],
  caveats: ['4-2-3-1 is a display layout, not the real shape.'],
};

const RESULT: WhatIfResult = {
  available: true,
  reason: null,
  current: { xg_for_per_match: 1.6 },
  projected: { xg_for_per_match: 1.8 },
  delta: {
    xg_for_per_match: 0.2,
    season_goals: 7,
    xg_against: {
      available: false,
      reason:
        'Not estimated: event data cannot attribute chances conceded to an individual defender.',
    },
  },
  range: {
    xg_for_per_match_low: 0,
    xg_for_per_match_high: 0.3,
    season_goals_low: 1.5,
    season_goals_high: 12,
    method: 'One standard error either side.',
  },
  range_reason: null,
  outgoing: { player_id: 5, name: 'Old Striker', comp_season: '9001_1', contribution_per90: 0.4 },
  incoming: { player_id: 2, name: 'New Striker', comp_season: '9002_1', contribution_per90: 0.7 },
  matches: 38,
  assumptions: ['Contribution = non-penalty goals + expected assists (xA), per 90 minutes.'],
  caveat: 'An estimate from last-season rates, not a forecast.',
  badge: 'Estimate',
};

function renderView(
  competitionCount = 2,
  example: ExampleSwap | null = null,
  extra: Record<string, string> = {},
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <NuqsTestingAdapter
      searchParams={example ? { team: '10', example: '1', ...extra } : { team: '10', ...extra }}
    >
      <QueryClientProvider client={client}>
        <SquadLabView
          dataVersion="dv1"
          teams={[{ team_id: 10, name: 'Alpha FC' }]}
          competitionCount={competitionCount}
          initialLineup={LINEUP}
          example={example}
        />
      </QueryClientProvider>
    </NuqsTestingAdapter>,
  );
}

const newStriker = {
  player_id: 2,
  comp_season: '9002_1',
  name: 'New Striker',
  team_name: 'Beta FC',
  position_group: 'ST' as const,
  minutes: 1800,
};

beforeEach(() => {
  window.localStorage.clear();
  act(() => shortlistStore.replace(EMPTY_SHORTLIST));
  vi.restoreAllMocks();
});

describe('EstimatePanel', () => {
  it('shows the rounded figures as given, the Estimate badge, the range and why xG against is missing', () => {
    render(<EstimatePanel state={{ kind: 'ready', result: RESULT }} />);
    const panel = screen.getByTestId('estimate-panel');
    expect(within(panel).getByText('Estimate', { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByTestId('estimate-season-goals')).toHaveTextContent(
      '+7.0 goals over 38 matches',
    );
    expect(screen.getByTestId('estimate-per-match')).toHaveTextContent('+0.2 xG for per match');
    expect(screen.getByTestId('estimate-range')).toHaveTextContent(
      'Range +1.5 to +12.0 goals over the season',
    );
    expect(screen.getByTestId('estimate-xga')).toHaveTextContent(
      'Not estimated: event data cannot attribute chances conceded',
    );
    expect(screen.getByText('Team xG for per match: 1.6 now, 1.8 after')).toBeInTheDocument();
  });

  it('says why when the API cannot estimate, and why when there is no range', () => {
    const { rerender } = render(
      <EstimatePanel
        state={{
          kind: 'ready',
          result: {
            ...RESULT,
            available: false,
            delta: null,
            reason: 'No per-90 figures for Fringe.',
          },
        }}
      />,
    );
    expect(screen.getByText('No per-90 figures for Fringe.')).toBeInTheDocument();
    rerender(
      <EstimatePanel
        state={{
          kind: 'ready',
          result: { ...RESULT, range: null, range_reason: 'No range: too few minutes.' },
        }}
      />,
    );
    expect(screen.getByTestId('estimate-range')).toHaveTextContent('No range: too few minutes.');
  });

  it('offers a retry on error', async () => {
    const retry = vi.fn();
    render(<EstimatePanel state={{ kind: 'error', retry }} />);
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledOnce();
  });
});

describe('WhatIfSliders', () => {
  it('hides the adjustment slider when there is only one competition', () => {
    const { rerender } = render(
      <WhatIfSliders value={DEFAULT_ASSUMPTIONS} onChange={() => {}} showAdjustment={false} />,
    );
    expect(screen.queryByTestId('adjustment-control')).toBeNull();
    expect(screen.getByRole('slider', { name: /Minutes share/ })).toBeInTheDocument();
    rerender(<WhatIfSliders value={DEFAULT_ASSUMPTIONS} onChange={() => {}} showAdjustment />);
    expect(screen.getByTestId('adjustment-control')).toBeInTheDocument();
  });

  it('reports a changed toggle with the other values kept', async () => {
    const onChange = vi.fn();
    render(<WhatIfSliders value={DEFAULT_ASSUMPTIONS} onChange={onChange} showAdjustment />);
    await userEvent.click(screen.getByLabelText('Finishing regresses'));
    expect(onChange).toHaveBeenCalledWith({ ...DEFAULT_ASSUMPTIONS, finishingRegresses: true });
  });
});

describe('params helpers', () => {
  it("builds the request with the incoming player's own season", () => {
    expect(
      buildWhatIfBody({
        teamId: 10,
        comp: '9001_1',
        slot: 'ST1',
        outgoingId: 5,
        incoming: newStriker,
        assumptions: DEFAULT_ASSUMPTIONS,
      }),
    ).toEqual({
      teamId: 10,
      comp: '9001_1',
      slot: 'ST1',
      outgoingId: 5,
      incomingId: 2,
      incomingComp: '9002_1',
      minutesShare: 0.8,
      finishingRegresses: false,
      adjustment: 1,
    });
  });

  it('signs figures', () => {
    expect([signed(0.2, 1), signed(-0.5, 1), signed(0, 1)]).toEqual(['+0.2', '-0.5', '0.0']);
  });
});

describe('SquadLabView', () => {
  it('offers a player search directly when the shortlist is empty', () => {
    renderView();
    expect(screen.getByText('Your shortlist is empty')).toBeInTheDocument();
    const search = screen.getByRole('search');
    expect(search).toHaveAttribute('action', '/');
    expect(
      within(search).getByRole('searchbox', { name: 'Search a player to shortlist' }),
    ).toHaveAttribute('name', 'q');
    expect(within(search).getByRole('button', { name: 'Search' })).toHaveAttribute(
      'type',
      'submit',
    );
    expect(
      screen.getByText('Assign a shortlisted player to a slot to see the estimate.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Try an example swap' })).toHaveAttribute(
      'href',
      '/squad-lab?team=10&example=1&comp=9001_1',
    );
  });

  it('draws the formation as magnets and shows a long name in full, not cut to initials', () => {
    const long = 'Cristiano Ronaldo dos Santos Aveiro';
    renderView(2, null);
    const striker = screen.getByTestId('slot-ST1');
    expect(striker).toHaveTextContent('Old Striker');
    expect(within(striker).getByText('OS')).toBeInTheDocument();
    expect(long.length).toBeGreaterThan(30);
    act(() => shortlistStore.update((d) => addEntry(d, { ...newStriker, name: long })));
    expect(screen.getByText(long)).toHaveAttribute('title', long);
  });

  it('opens an example swap already made, from outside the shortlist, and asks for its estimate', async () => {
    const post = vi.spyOn(api, 'postWhatIf').mockResolvedValue(RESULT);
    renderView(2, { slotId: 'ST1', entry: newStriker });
    expect(screen.getByTestId('incoming-ST1')).toHaveTextContent('In: New Striker');
    expect(screen.getByText('Example, Beta FC, Striker, 1800 min')).toBeInTheDocument();
    await waitFor(() => expect(post).toHaveBeenCalledOnce());
    expect(await screen.findByTestId('estimate-season-goals')).toBeInTheDocument();
    expect(shortlistStore.getSnapshot().data.entries).toHaveLength(0);
  });

  it('assigns a shortlisted player with the select and requests the estimate, then re-requests on a slider change', async () => {
    act(() => shortlistStore.update((d) => addEntry(d, newStriker)));
    const post = vi.spyOn(api, 'postWhatIf').mockResolvedValue(RESULT);
    renderView();
    await userEvent.selectOptions(screen.getByLabelText('Assign New Striker to slot'), 'ST1');
    expect(screen.getByTestId('incoming-ST1')).toHaveTextContent('In: New Striker');
    await waitFor(() => expect(post).toHaveBeenCalledOnce());
    expect(post.mock.calls[0]?.[0]).toMatchObject({
      teamId: 10,
      slot: 'ST1',
      outgoingId: 5,
      incomingId: 2,
      incomingComp: '9002_1',
      finishingRegresses: false,
    });
    expect(await screen.findByTestId('estimate-season-goals')).toHaveTextContent(
      '+7.0 goals over 38 matches',
    );

    await userEvent.click(screen.getByLabelText('Finishing regresses'));
    await waitFor(() => expect(post).toHaveBeenCalledTimes(2));
    expect(post.mock.calls[1]?.[0]).toMatchObject({ finishingRegresses: true });
  });

  it('shows no estimate for a slot with no current player', async () => {
    act(() => shortlistStore.update((d) => addEntry(d, newStriker)));
    const post = vi.spyOn(api, 'postWhatIf').mockResolvedValue(RESULT);
    renderView();
    await userEvent.selectOptions(screen.getByLabelText('Assign New Striker to slot'), 'CB1');
    expect(screen.getByText(/has no current player in the data/)).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });

  it('hides the adjustment slider with one competition', () => {
    renderView(1);
    expect(screen.queryByTestId('adjustment-control')).toBeNull();
  });
});

describe('scenario params', () => {
  const load = createLoader(squadLabParsers);

  it('round-trips an assignment and rejects malformed ones', () => {
    const a = { slot: 'DM_CM2', player_id: 42, comp: '9002_1' };
    expect(formatAssignment(a)).toBe('DM_CM2.42.9002_1');
    expect(parseAssignment('DM_CM2.42.9002_1')).toEqual(a);
    for (const bad of ['', 'ST1.42', 'ST1.x.9001_1', 'st1.4.9001_1', 'ST1.4.a.b', 'ST1.-3.9001_1'])
      expect(parseAssignment(bad)).toBeNull();
  });

  it('reads a whole scenario from a link and builds one back', () => {
    const href = scenarioHref({
      team: 10,
      comp: '9001_1',
      assignments: [
        { slot: 'ST1', player_id: 2, comp: '9002_1' },
        { slot: 'CB1', player_id: 3, comp: '9001_1' },
      ],
    });
    expect(href).toBe('/squad-lab?team=10&comp=9001_1&a=ST1.2.9002_1%2CCB1.3.9001_1');
    const parsed = load(href.split('?')[1] ?? '');
    expect(parsed.team).toBe(10);
    expect(parsed.a).toEqual([
      { slot: 'ST1', player_id: 2, comp: '9002_1' },
      { slot: 'CB1', player_id: 3, comp: '9001_1' },
    ]);
    expect(load('ms=0.55&fr=1')).toMatchObject({ ms: 0.55, fr: true });
    expect(load('ms=banana').ms).toBeNull();
    expect(load('ms=5').ms).toBe(1);
  });
});

describe('own players in the tray', () => {
  it('greys a player already at the selected team, says so in text and blocks assignment', async () => {
    act(() => shortlistStore.update((d) => addEntry(d, { ...newStriker, team_name: 'Alpha FC' })));
    const post = vi.spyOn(api, 'postWhatIf').mockResolvedValue(RESULT);
    renderView();
    const item = screen.getByTestId('tray-item');
    expect(within(item).getByTestId('tray-own-reason')).toHaveTextContent('Already at Alpha FC');
    const select = screen.getByLabelText('Assign New Striker to slot');
    expect(select).toBeDisabled();
    expect(select).toHaveAccessibleDescription('Already at Alpha FC');
    expect(within(item).getByTestId('tray-drag-handle')).toBeDisabled();
    expect(post).not.toHaveBeenCalled();
  });

  it('leaves players from other teams assignable', () => {
    act(() => shortlistStore.update((d) => addEntry(d, newStriker)));
    renderView();
    expect(screen.queryByTestId('tray-own-reason')).toBeNull();
    expect(screen.getByLabelText('Assign New Striker to slot')).toBeEnabled();
  });
});

describe('scenario link on an empty shortlist', () => {
  const header = {
    player_id: 2,
    name: 'New Striker',
    nickname: null,
    comp_season: '9002_1',
    team_id: 20,
    team_name: 'Beta FC',
    position_group: 'ST',
    minutes: 1800,
  } as unknown as Awaited<ReturnType<typeof api.fetchPlayerHeader>>;

  it('loads the player under From the link, runs the estimate and offers Add to shortlist', async () => {
    const fetchHeader = vi.spyOn(api, 'fetchPlayerHeader').mockResolvedValue(header);
    const post = vi.spyOn(api, 'postWhatIf').mockResolvedValue(RESULT);
    renderView(2, null, { a: 'ST1.2.9002_1', ms: '0.5', fr: '1' });
    expect(await screen.findByTestId('incoming-ST1')).toHaveTextContent('In: New Striker');
    expect(fetchHeader).toHaveBeenCalledWith(2, '9002_1');
    const section = screen.getByTestId('tray-from-link');
    expect(within(section).getByText('From the link')).toBeInTheDocument();
    await waitFor(() => expect(post).toHaveBeenCalledOnce());
    expect(post.mock.calls[0]?.[0]).toMatchObject({
      slot: 'ST1',
      incomingId: 2,
      incomingComp: '9002_1',
      minutesShare: 0.5,
      finishingRegresses: true,
    });
    expect(await screen.findByTestId('estimate-season-goals')).toBeInTheDocument();
    expect(shortlistStore.getSnapshot().data.entries).toHaveLength(0);

    await userEvent.click(screen.getByRole('button', { name: 'Add New Striker to shortlist' }));
    expect(shortlistStore.getSnapshot().data.entries).toHaveLength(1);
    await waitFor(() => expect(screen.queryByTestId('tray-from-link')).toBeNull());
    expect(screen.getByTestId('incoming-ST1')).toBeInTheDocument();
  });

  it('says so when a player in the link cannot be loaded', async () => {
    vi.spyOn(api, 'fetchPlayerHeader').mockResolvedValue(null);
    renderView(2, null, { a: 'ST1.2.9002_1' });
    expect(await screen.findByText('One player in this link could not be loaded.')).toBeVisible();
  });
});

describe('placeLinkRefs', () => {
  const ref = (slot: string, id: number) => ({ slot, player_id: id, comp: '9001_1' });

  it('keeps a slot the lineup has, and moves one it lacks to a free slot of the same group', () => {
    const lineup = ['GK1', 'ST1', 'AM_W1', 'AM_W2'];
    expect(placeLinkRefs([ref('ST1', 1), ref('AM_W3', 2), ref('ST2', 3)], lineup)).toEqual({
      ST1: '1:9001_1',
      AM_W1: '2:9001_1',
    });
  });

  it('drops a player whose group has no slot', () => {
    expect(placeLinkRefs([ref('CB1', 1)], ['GK1', 'ST1'])).toEqual({});
  });
});
