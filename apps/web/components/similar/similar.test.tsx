import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NuqsTestingAdapter, type OnUrlUpdateFunction } from 'nuqs/adapters/testing';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '@/lib/api';
import type { RolesResult, SimilarResult, SimilarRow } from '@/lib/api';
import { RoleBadge } from './RoleBadge';
import { RoleExplorer, topMetrics } from './RoleExplorer';
import { describeActiveFilters, explainDifference, rankShared, SimilarList } from './SimilarList';
import { SimilarView } from './SimilarView';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const dim = (id: string, label: string, t: number, o: number) => ({
  metric_id: id,
  label,
  z_target: t,
  z_other: o,
});

function row(over: Partial<SimilarRow> = {}): SimilarRow {
  return {
    player_id: 22,
    name: 'Bo Winger',
    nickname: null,
    comp_season: '2/27',
    competition_name: 'Synthetic League',
    team_id: 3,
    team_name: 'B FC',
    position_group: 'ST',
    role_id: 1,
    role_label: 'Target forward',
    age_at_start: 23.4,
    minutes: 1450,
    score: 0.912,
    shared_strengths: [
      dim('a', 'Aerial wins', 2.5, 0.4),
      dim('b', 'npxG / 90', 1.4, 1.2),
      dim('c', 'Shots / 90', 1.1, 1.6),
    ],
    biggest_difference: { ...dim('d', 'Dribbles / 90', -0.2, 1.9), higher: 'other' },
    ...over,
  };
}

function result(over: Partial<SimilarResult> = {}): SimilarResult {
  return {
    player_id: 11,
    name: 'Ada Striker',
    nickname: null,
    comp_season: '2/27',
    position_group: 'ST',
    role_id: 1,
    role_label: 'Target forward',
    available: true,
    reason: null,
    method: 'weighted_cosine' as const,
    dimensions: 12,
    pool_size: 40,
    filters: {
      max_age: null,
      max_minutes: null,
      limit: 10,
      other_comps_only: { requested: false, available: true, applied: false, reason: null },
    },
    results: [row()],
    caveats: [],
    ...over,
  };
}

function wrap(
  ui: ReactNode,
  opts: { searchParams?: string; onUrlUpdate?: OnUrlUpdateFunction } = {},
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <NuqsTestingAdapter
      searchParams={opts.searchParams ?? ''}
      onUrlUpdate={opts.onUrlUpdate}
      hasMemory
    >
      <QueryClientProvider client={client}>{ui}</QueryClientProvider>
    </NuqsTestingAdapter>,
  );
}

const roles: RolesResult = {
  comp_season: '2/27',
  empty_reason: null,
  roles: [
    {
      comp_season: '2/27',
      position_group: 'ST',
      role_id: 1,
      role_label: 'Target forward',
      size: 14,
      centroid: [
        { metric_id: 'a', label: 'Aerial wins', z: 1.8 },
        { metric_id: 'b', label: 'npxG / 90', z: 0.9 },
        { metric_id: 'c', label: 'Dribbles / 90', z: -1.1 },
        { metric_id: 'd', label: 'Shots / 90', z: 1.2 },
        { metric_id: 'e', label: 'xA / 90', z: 0.1 },
      ],
      exemplars: [{ player_id: 5, name: 'Cy Nine', team_name: 'C FC', minutes: 2000 }],
    },
    {
      comp_season: '2/27',
      position_group: 'ST',
      role_id: 2,
      role_label: 'Poacher',
      size: 9,
      centroid: [],
      exemplars: [],
    },
  ],
};

beforeEach(() => vi.restoreAllMocks());

describe('explanation ranking', () => {
  it('ranks shared strengths by the weaker side and caps at three', () => {
    const ranked = rankShared([
      dim('lopsided', 'Lopsided', 3, 0.2),
      dim('both', 'Both high', 1.5, 1.4),
      dim('mid', 'Mid', 1, 1),
      dim('low', 'Low', 0.6, 0.6),
    ]);
    expect(ranked.map((d) => d.metric_id)).toEqual(['both', 'mid', 'low']);
  });

  it('names who is higher on the biggest difference', () => {
    expect(explainDifference(row(), 'Ada Striker')).toBe(
      'Bo Winger is much higher on Dribbles / 90',
    );
    expect(
      explainDifference(
        row({ biggest_difference: { ...dim('d', 'Tackles / 90', 2, 0), higher: 'target' } }),
        'Ada Striker',
      ),
    ).toBe('Ada Striker is much higher on Tackles / 90');
    expect(explainDifference(row({ biggest_difference: null }), 'Ada Striker')).toBeNull();
  });

  it('describes only the filters that shaped the list', () => {
    const f = result().filters;
    expect(describeActiveFilters(f)).toEqual([]);
    expect(
      describeActiveFilters({
        ...f,
        max_age: 21,
        max_minutes: 900,
        other_comps_only: { ...f.other_comps_only, applied: true },
      }),
    ).toEqual(['age 21 or younger', '900 minutes or fewer', 'other competitions only']);
  });
});

describe('SimilarList and RoleBadge', () => {
  it('shows score, ranked shared strengths, the difference, role and a compare link', () => {
    render(<SimilarList result={result()} />);
    const item = screen.getByTestId('similar-row');
    expect(within(item).getByRole('link', { name: 'Bo Winger' })).toHaveAttribute(
      'href',
      '/players/22?comp=2%2F27',
    );
    expect(within(item).getByText('91% similar')).toBeInTheDocument();
    expect(
      within(item)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['npxG / 90', 'Shots / 90', 'Aerial wins']);
    expect(within(item).getByText('Bo Winger is much higher on Dribbles / 90')).toBeInTheDocument();
    expect(within(item).getByText('Target forward')).toBeInTheDocument();
    expect(within(item).getByRole('link', { name: 'Compare with Bo Winger' })).toHaveAttribute(
      'href',
      '/compare?ids=11,22&comp=2%2F27',
    );
  });

  it('does not pin a season in the compare link for a player from another competition-season', () => {
    render(<SimilarList result={result({ results: [row({ comp_season: '11/27' })] })} />);
    expect(screen.getByRole('link', { name: /Compare with/ })).toHaveAttribute(
      'href',
      '/compare?ids=11,22',
    );
  });

  it('says speed on the ball in words, as a strength, a difference and a percentile', () => {
    const speed = { ...dim('speed_on_ball', 'Speed on the ball', 1.5, 1.2) };
    const quick = row({
      shared_strengths: [speed],
      biggest_difference: { ...speed, higher: 'target' },
      // 30 of the 31 ranked are slower than him.
      speed_on_ball: { percentile: (30.5 / 31) * 100, runs: 87, pool_size: 31 },
    });
    render(<SimilarList result={result({ results: [quick] })} />);
    const item = screen.getByTestId('similar-row');
    expect(within(item).getByText('Both are quick on the ball.')).toBeInTheDocument();
    expect(within(item).getByText('Ada Striker is much quicker on the ball')).toBeInTheDocument();
    expect(
      within(item).getByText('Speed on the ball: quicker than 97% of those in his position'),
    ).toBeInTheDocument();
    expect(within(item).queryByRole('listitem')).toBeNull();
    expect(within(item).queryByText(/No metric where both/)).toBeNull();
  });

  it('a missing role is a labelled muted badge, not a blank', () => {
    render(<RoleBadge label={null} />);
    expect(screen.getByText('No role')).toHaveAttribute(
      'title',
      expect.stringContaining('enough minutes'),
    );
  });
});

describe('RoleExplorer', () => {
  it("lists roles with defining metrics and exemplars and marks the player's own", async () => {
    vi.spyOn(api, 'fetchRoles').mockResolvedValue(roles);
    wrap(<RoleExplorer comp="2/27" position="ST" ownRoleId={1} dataVersion="v1" />);
    const items = await screen.findAllByTestId('role-item');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveAttribute('data-own', 'true');
    expect(within(items[0]!).getByText('This player')).toBeInTheDocument();
    expect(within(items[0]!).getByText(/Aerial wins, Shots \/ 90, npxG \/ 90/)).toBeInTheDocument();
    expect(within(items[0]!).getByRole('link', { name: 'Cy Nine' })).toBeInTheDocument();
    expect(items[1]).not.toHaveAttribute('data-own');
    expect(topMetrics(roles.roles[0]!)).toEqual(['Aerial wins', 'Shots / 90', 'npxG / 90']);
  });

  it('states why roles are unavailable', async () => {
    vi.spyOn(api, 'fetchRoles').mockResolvedValue({
      comp_season: '2/27',
      roles: [],
      empty_reason: 'No roles: too few profiled players.',
    });
    wrap(<RoleExplorer comp="2/27" position="ST" ownRoleId={null} dataVersion="v2" />);
    expect(await screen.findByText('No roles: too few profiled players.')).toBeInTheDocument();
  });
});

describe('SimilarView states', () => {
  const props = {
    playerId: 11,
    comp: '2/27',
    position: 'ST' as const,
    dataVersion: 'v1',
    initialKey: '["2/27",null,null,false]',
  };

  beforeEach(() => {
    vi.spyOn(api, 'fetchRoles').mockResolvedValue(roles);
  });

  it('renders the server result without refetching', () => {
    const fetch = vi.spyOn(api, 'fetchSimilar');
    wrap(<SimilarView {...props} initialResult={result()} />);
    expect(screen.getAllByTestId('similar-row')).toHaveLength(1);
    expect(
      screen.getByText('1 of 40 candidates shown, compared on 12 metrics'),
    ).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('disables "other competitions" with the reason when one competition is loaded', () => {
    const reason =
      'Only one competition-season is loaded, so there is no other competition to search.';
    const r = result({
      filters: {
        ...result().filters,
        other_comps_only: { requested: false, available: false, applied: false, reason },
      },
    });
    wrap(<SimilarView {...props} initialResult={r} />);
    const box = screen.getByRole('checkbox', { name: 'Other competitions only' });
    expect(box).toBeDisabled();
    expect(screen.getByText(new RegExp(reason))).toBeInTheDocument();
    expect(box).toHaveAccessibleDescription(expect.stringContaining('Only one competition-season'));
  });

  it('an unavailable profile says why instead of showing an empty list', () => {
    wrap(
      <SimilarView
        {...props}
        initialResult={result({
          available: false,
          reason: 'No similarity profile: under 900 minutes.',
          results: [],
        })}
      />,
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      'No similarity profile: under 900 minutes.',
    );
  });

  it('names the filter that left no matches', () => {
    const f = result().filters;
    wrap(
      <SimilarView
        {...props}
        initialResult={result({ results: [], filters: { ...f, max_age: 19 } })}
      />,
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      'Nothing is left after: age 19 or younger',
    );
  });

  it('a filter change goes to the URL and refetches with it', async () => {
    const onUrlUpdate = vi.fn();
    const fetch = vi
      .spyOn(api, 'fetchSimilar')
      .mockResolvedValue(result({ results: [row({ name: 'Young Gun' })] }));
    wrap(<SimilarView {...props} initialResult={result()} />, { onUrlUpdate });
    await userEvent.type(screen.getByLabelText('Max age'), '21');
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(11, expect.objectContaining({ comp: '2/27', maxAge: 21 })),
    );
    expect(onUrlUpdate.mock.calls.at(-1)?.[0].searchParams.get('maxAge')).toBe('21');
    expect(await screen.findByText('Young Gun')).toBeInTheDocument();
  });

  it('applies the other-competitions filter when it is available', async () => {
    const fetch = vi
      .spyOn(api, 'fetchSimilar')
      .mockResolvedValue(result({ results: [row({ comp_season: '11/27', name: 'Abroad Ace' })] }));
    wrap(<SimilarView {...props} initialResult={result()} />);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Other competitions only' }));
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(11, expect.objectContaining({ otherCompsOnly: true })),
    );
    expect(await screen.findByText('Abroad Ace')).toBeInTheDocument();
  });

  it('shows an error with retry when the request fails', async () => {
    vi.spyOn(api, 'fetchSimilar').mockRejectedValue(new api.ApiError('down', 500));
    wrap(<SimilarView {...props} initialResult={null} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be loaded');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});
