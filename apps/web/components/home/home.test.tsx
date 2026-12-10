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
  opts: { searchParams?: string; onUrlUpdate?: OnUrlUpdateFunction } = {},
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <NuqsTestingAdapter searchParams={opts.searchParams ?? ''} onUrlUpdate={opts.onUrlUpdate}>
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
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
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
    wrap(<ResultsTable dataVersion="v1" initialPage={makePage([makeRow(7, 'A B')])} />);
    expect(screen.getByRole('button', { name: /Minutes played/ })).toBeInTheDocument();
    expect(screen.getByText(/Players under 900 minutes are hidden/)).toBeInTheDocument();
  });
});
