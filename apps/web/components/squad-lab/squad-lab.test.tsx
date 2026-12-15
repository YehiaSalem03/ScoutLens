import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NuqsTestingAdapter } from 'nuqs/adapters/testing';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '@/lib/api';
import type { SquadLineup, WhatIfResult } from '@/lib/api';
import { buildWhatIfBody, DEFAULT_ASSUMPTIONS, signed } from '@/lib/squad-lab-params';
import { EMPTY_SHORTLIST } from '@/lib/storage/shortlist-schema';
import { addEntry, shortlistStore } from '@/lib/storage/shortlist-store';
import { EstimatePanel } from './EstimatePanel';
import { SquadLabView, type ExampleSwap } from './SquadLabView';
import { WhatIfSliders } from './WhatIfSliders';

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

function renderView(competitionCount = 2, example: ExampleSwap | null = null) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <NuqsTestingAdapter searchParams={example ? { team: '10', example: '1' } : { team: '10' }}>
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
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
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
