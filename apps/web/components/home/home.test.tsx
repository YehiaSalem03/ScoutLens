import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NuqsTestingAdapter, type OnUrlUpdateFunction } from 'nuqs/adapters/testing';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '@/lib/api';
import { makePage, makeRow } from '@/test/factories';
import { FilterBar } from './FilterBar';
import { ResultsTable } from './ResultsTable';
import { SearchBar } from './SearchBar';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

function wrap(
  ui: ReactNode,
  opts: {
    searchParams?: string;
    onUrlUpdate?: OnUrlUpdateFunction;
    hasMemory?: boolean;
  } = {},
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <NuqsTestingAdapter
      searchParams={opts.searchParams ?? ''}
      onUrlUpdate={opts.onUrlUpdate}
      hasMemory={opts.hasMemory ?? false}
    >
      <QueryClientProvider client={client}>{ui}</QueryClientProvider>
    </NuqsTestingAdapter>,
  );
}

beforeEach(() => {
  push.mockReset();
  vi.restoreAllMocks();
});

describe('ResultsTable', () => {
  it('renders the server page without refetching and navigates on row click', async () => {
    const fetchSpy = vi.spyOn(api, 'fetchPlayerSearch');
    const page = makePage([makeRow(7, 'Jamie Vardy'), makeRow(8, 'Riyad Mahrez')]);
    wrap(<ResultsTable dataVersion="v1" initialPage={page} />);

    expect(screen.getByText('2 players')).toBeInTheDocument();
    expect(screen.getAllByTestId('player-row')).toHaveLength(2);
    expect(fetchSpy).not.toHaveBeenCalled();

    await userEvent.click(screen.getAllByText('Synthetic FC')[0]!);
    expect(push).toHaveBeenCalledWith('/players/7?comp=2%2F27');
  });

  it('shows a percentile bar per key metric', () => {
    wrap(<ResultsTable dataVersion="v1" initialPage={makePage([makeRow(7, 'Jamie Vardy')])} />);
    expect(screen.getByRole('meter', { name: 'npxG / 90' })).toHaveAttribute('aria-valuenow', '82');
  });

  it('explains an empty result with the active filters', () => {
    wrap(<ResultsTable dataVersion="v1" initialPage={makePage([], { total: 0 })} />, {
      searchParams: '?pos=ST&minMinutes=900',
    });
    expect(screen.getByRole('status')).toHaveTextContent(
      'No strikers with ≥ 900 min match these filters.',
    );
  });

  it('fetches when the URL differs from the server page and shows an error with retry', async () => {
    vi.spyOn(api, 'fetchPlayerSearch').mockRejectedValue(new api.ApiError('down', 503));
    wrap(<ResultsTable dataVersion="v1" initialPage={null} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load players');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('sorts by a column through the URL', async () => {
    const updates: string[] = [];
    vi.spyOn(api, 'fetchPlayerSearch').mockResolvedValue(makePage([makeRow(7, 'Jamie Vardy')]));
    wrap(<ResultsTable dataVersion="v1" initialPage={makePage([makeRow(7, 'Jamie Vardy')])} />, {
      onUrlUpdate: ({ queryString }) => updates.push(queryString),
    });
    await userEvent.click(screen.getByRole('button', { name: 'Player' }));
    await waitFor(() => expect(updates.at(-1)).toContain('sort=name'));
    expect(updates.at(-1)).toContain('dir=asc');
  });
});

describe('FilterBar basis switch', () => {
  it('offers Total and Per 90 for a metric sort and writes the choice to the URL', async () => {
    const updates: string[] = [];
    wrap(<FilterBar ageUnknownExcluded={null} />, {
      searchParams: '?sort=assists',
      onUrlUpdate: ({ queryString }) => updates.push(queryString),
    });
    const group = screen.getByRole('group', { name: 'Rank by' });
    expect(within(group).getByRole('button', { name: 'Total' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await userEvent.click(within(group).getByRole('button', { name: 'Per 90' }));
    await waitFor(() => expect(updates.at(-1)).toContain('basis=per90'));
    await userEvent.click(within(group).getByRole('button', { name: 'Total' }));
    await waitFor(() => expect(updates.at(-1) ?? '').not.toContain('basis'));
  });

  it('is hidden when the list is sorted by a column that is not a metric', () => {
    wrap(<FilterBar ageUnknownExcluded={null} />, { searchParams: '?sort=minutes' });
    expect(screen.queryByRole('group', { name: 'Rank by' })).toBeNull();
  });
});

describe('FilterBar', () => {
  it('round-trips position, age and minutes through the URL', async () => {
    const updates: string[] = [];
    wrap(<FilterBar ageUnknownExcluded={4} />, {
      onUrlUpdate: ({ queryString }) => updates.push(queryString),
    });
    expect(screen.getByText('Unknown age excluded: 4')).toBeInTheDocument();

    await userEvent.click(
      within(screen.getByRole('group', { name: 'Position' })).getByRole('button', {
        name: 'Striker',
      }),
    );
    await waitFor(() => expect(updates.at(-1)).toContain('pos=ST'));

    await userEvent.type(screen.getByLabelText('Min age'), '21');
    await waitFor(() => expect(updates.at(-1)).toContain('ageMin=21'));
  });

  it('reads initial values from the URL', () => {
    wrap(<FilterBar ageUnknownExcluded={null} />, {
      searchParams: '?pos=CB&ageMax=23&minMinutes=900',
    });
    const chips = within(screen.getByRole('group', { name: 'Position' }));
    expect(chips.getByRole('button', { name: 'Centre-back' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(chips.getByRole('button', { name: 'All positions' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(screen.getByLabelText('Max age')).toHaveValue(23);
    expect(screen.getByLabelText('Minimum minutes played')).toHaveValue(900);
  });
});

describe('FilterBar midfield role', () => {
  it('appears only for midfielders, writes the choice and drops it with the position', async () => {
    const updates: string[] = [];
    wrap(<FilterBar ageUnknownExcluded={null} />, {
      hasMemory: true,
      onUrlUpdate: ({ queryString }) => updates.push(queryString),
    });
    expect(screen.queryByRole('group', { name: 'Midfield role' })).toBeNull();
    const chips = within(screen.getByRole('group', { name: 'Position' }));

    await userEvent.click(chips.getByRole('button', { name: 'Midfielder' }));
    const roles = await screen.findByRole('group', { name: 'Midfield role' });
    await userEvent.click(within(roles).getByRole('button', { name: 'Holding midfielder (6)' }));
    await waitFor(() => expect(updates.at(-1)).toContain('midfield=six'));
    expect(await screen.findByText(/A player between roles shows under both/)).toBeInTheDocument();

    await userEvent.click(chips.getByRole('button', { name: 'Striker' }));
    await waitFor(() => expect(updates.at(-1) ?? '').not.toContain('midfield'));
    expect(screen.queryByRole('group', { name: 'Midfield role' })).toBeNull();
  });
});

describe('SearchBar', () => {
  it('writes the query to the URL after the debounce', async () => {
    const updates: string[] = [];
    wrap(<SearchBar />, { onUrlUpdate: ({ queryString }) => updates.push(queryString) });
    await userEvent.type(within(document.body).getByRole('searchbox'), 'vardy');
    await waitFor(() => expect(updates.at(-1)).toContain('q=vardy'), { timeout: 2000 });
  });
});

describe('ResultsTable selection', () => {
  const rows = () => [
    makeRow(7, 'Jamie Vardy'),
    makeRow(8, 'Riyad Mahrez'),
    makeRow(9, 'Danny Drinkwater'),
  ];

  it('offers compare only for two or three selected players and links with their ids', async () => {
    wrap(<ResultsTable dataVersion="v1" initialPage={makePage(rows())} />);
    expect(screen.queryByRole('region', { name: /selected/ })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('checkbox', { name: 'Select Jamie Vardy' }));
    const bar = screen.getByRole('region', { name: '1 selected' });
    expect(within(bar).getByRole('button', { name: 'Compare selected' })).toBeDisabled();

    await userEvent.click(screen.getByRole('checkbox', { name: 'Select Riyad Mahrez' }));
    const link = within(screen.getByRole('region', { name: '2 selected' })).getByRole('link', {
      name: 'Compare selected',
    });
    expect(link).toHaveAttribute('href', '/compare?ids=7,8&comp=2%2F27');
    expect(push).not.toHaveBeenCalled();
  });

  it('adds the selection to the shortlist and clears it', async () => {
    window.localStorage.clear();
    wrap(<ResultsTable dataVersion="v1" initialPage={makePage(rows())} />);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select Jamie Vardy' }));
    await userEvent.click(screen.getByRole('button', { name: 'Add to shortlist' }));
    expect(screen.queryByRole('region', { name: /selected/ })).not.toBeInTheDocument();
    expect(window.localStorage.getItem('scoutlens.shortlist.v1')).toContain('Jamie Vardy');
  });
});

describe('ResultsTable formatting', () => {
  it('shows whole-year ages, position names and the nickname instead of raw values', () => {
    const rows = [
      makeRow(7, 'Juan Manuel Mata Garcia', {
        nickname: 'Juan Mata',
        age: 30.472279260780287,
        position_group: 'DM_CM',
      }),
      makeRow(8, 'No Position', { position_group: null, age: null }),
    ];
    wrap(<ResultsTable dataVersion="v1" initialPage={makePage(rows)} />);
    const [first, second] = screen.getAllByTestId('player-row');
    expect(within(first!).getByRole('link', { name: 'Juan Mata' })).toBeInTheDocument();
    expect(within(first!).getByText('30')).toBeInTheDocument();
    expect(within(first!).getByText('Midfielder')).toBeInTheDocument();
    expect(first).not.toHaveTextContent('DM_CM');
    expect(first).not.toHaveTextContent('30.4');
    expect(within(second!).getAllByText('–')).toHaveLength(2);
  });

  it('labels the minutes column and explains the 900-minute default', () => {
    wrap(<ResultsTable dataVersion="v1" initialPage={makePage([makeRow(7, 'A B')])} />, {
      searchParams: '?view=detailed',
    });
    expect(screen.getByRole('button', { name: /Minutes played/ })).toBeInTheDocument();
    expect(screen.getByText(/Players under 900 minutes are hidden/)).toBeInTheDocument();
  });
});

describe('ResultsTable on phones', () => {
  it('stacks each row with a one-line summary and keeps the percentile bars', () => {
    wrap(
      <ResultsTable
        dataVersion="v1"
        initialPage={makePage([
          makeRow(7, 'Jamie Vardy', { minutes: 1980, matches: 22, age: 30.4 }),
        ])}
      />,
      { searchParams: '?view=detailed' },
    );
    const [row] = screen.getAllByTestId('player-row');
    // The table columns are hidden below md and the summary line replaces them.
    expect(row!.className).toContain('max-md:flex');
    expect(within(row!).getByText('Striker, age 30, 1,980 minutes, 22 appearances')).toHaveClass(
      'md:hidden',
    );
    const cells = within(row!).getAllByRole('cell');
    expect(cells.filter((c) => c.className.includes('max-md:hidden'))).toHaveLength(4);
    // The bars stay, on their own full-width line.
    const bars = within(row!).getByRole('meter', { name: 'npxG / 90' });
    expect(bars.closest('td')?.className).toContain('max-md:w-full');
    expect(screen.getByRole('table')).toBeInTheDocument();
  });
});

describe('ResultsTable refetch feedback', () => {
  it('shows a progress bar and "Updating…" while it refetches, then the new count', async () => {
    let resolve: (page: api.PlayerSearchPage) => void = () => undefined;
    vi.spyOn(api, 'fetchPlayerSearch').mockImplementation(() => new Promise((r) => (resolve = r)));
    wrap(<ResultsTable dataVersion="v1" initialPage={makePage([makeRow(7, 'A B')])} />, {
      hasMemory: true,
    });
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(screen.getByText('1 player')).toBeInTheDocument();

    await userEvent.click(
      within(screen.getByRole('group', { name: 'Position' })).getByRole('button', {
        name: 'Striker',
      }),
    );
    expect(screen.getByRole('progressbar', { name: 'Updating…' })).toBeInTheDocument();
    expect(screen.getByText('Updating…', { selector: 'p' })).toBeInTheDocument();

    resolve(makePage([makeRow(8, 'C D'), makeRow(9, 'E F')]));
    expect(await screen.findByText('2 players')).toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });
});

describe('ResultsTable empty result', () => {
  it('offers to clear the filters and to search every position', async () => {
    const updates: string[] = [];
    wrap(<ResultsTable dataVersion="v1" initialPage={makePage([], { total: 0 })} />, {
      searchParams: '?pos=ST&q=zzz',
      onUrlUpdate: ({ queryString }) => updates.push(queryString),
    });
    await userEvent.click(screen.getByRole('button', { name: 'Search all positions' }));
    await waitFor(() => expect(updates.at(-1)).not.toContain('pos='));
    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(updates.at(-1) ?? '').not.toContain('q='));
  });
});

describe('FilterBar on phones', () => {
  it('keeps the lesser filters behind a More filters button', async () => {
    wrap(<FilterBar ageUnknownExcluded={null} />);
    const toggle = screen.getByRole('button', { name: 'More filters' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    const panel = document.getElementById(toggle.getAttribute('aria-controls')!)!;
    expect(panel.className).toContain('hidden');
    await userEvent.click(toggle);
    expect(screen.getByRole('button', { name: 'Fewer filters' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(panel.className).not.toMatch(/(^| )hidden( |$)/);
    expect(within(panel).getByLabelText('Min age')).toBeInTheDocument();
  });
});
