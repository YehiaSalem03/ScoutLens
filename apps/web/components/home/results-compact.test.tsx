import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NuqsTestingAdapter, type OnUrlUpdateFunction } from 'nuqs/adapters/testing';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { makePage, makeRow } from '@/test/factories';
import { ResultsTable } from './ResultsTable';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const metric = (id: string, label: string, percentile: number | null = 90) => ({
  metric_id: id,
  label,
  unit: '',
  kind: 'per90' as const,
  polarity: 'higher_better' as const,
  total: 11,
  per90: 0.51,
  percentile,
});

function striker(sorted = true) {
  return {
    ...makeRow(7, 'Jamie Vardy'),
    key_metrics: [
      metric('npxg_per90', 'npxG / 90', 82),
      metric('shots_per90', 'Shots / 90', 74),
      metric('box_touches', 'Box touches', 66),
      metric('xa', 'xA / 90', 40),
    ],
    ...(sorted ? { sort_metric: metric('np_goals', 'Non-penalty goals', 97) } : {}),
  };
}

function view(searchParams = '', onUrlUpdate?: OnUrlUpdateFunction, row = striker()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <NuqsTestingAdapter searchParams={searchParams} onUrlUpdate={onUrlUpdate} hasMemory>
      <QueryClientProvider client={client}>
        <ResultsTable dataVersion="v1" initialPage={makePage([row])} />
      </QueryClientProvider>
    </NuqsTestingAdapter>,
  );
}

describe('ResultsTable compact view', () => {
  it('is the default view and has no "Sorted by" chip in any row', () => {
    view('?sort=np_goals');
    expect(screen.getByRole('button', { name: 'Compact' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(screen.getByTestId('player-row')).queryByText('Sorted by')).toBeNull();
  });

  it('names the sorted metric in the column header, with the sort direction', () => {
    view('?sort=np_goals');
    const header = screen.getByRole('columnheader', { name: /Non-penalty goals/ });
    expect(header).toHaveAttribute('aria-sort', 'descending');
  });

  it('shows the total on the total basis and the rate on the per 90 basis, on one line', () => {
    const { unmount } = view('?sort=np_goals');
    const figure = within(screen.getByTestId('player-row')).getByText('11 total', {
      selector: 'span.whitespace-nowrap',
    });
    expect(figure).toBeInTheDocument();
    unmount();
    view('?sort=np_goals&basis=per90');
    expect(
      within(screen.getByTestId('player-row')).getByText('0.51 per 90', {
        selector: 'span.whitespace-nowrap',
      }),
    ).toBeInTheDocument();
  });

  it('keeps the lead bar accessible as sorted by the metric, with its percentile', () => {
    view('?sort=np_goals');
    const bar = within(screen.getByTestId('player-row')).getByRole('meter');
    expect(bar).toHaveAccessibleName('Sorted by Non-penalty goals');
    expect(bar).toHaveTextContent('97');
  });

  it('shows three key metrics as percentile numbers named on focus', async () => {
    view('?sort=np_goals');
    const row = within(screen.getByTestId('player-row'));
    const chips = row.getAllByRole('img');
    expect(chips).toHaveLength(3);
    expect(chips[0]).toHaveAccessibleName(/npxG \/ 90: .*82/);
    expect(chips[0]).toHaveTextContent('82');
    expect(chips[0]).toHaveAttribute('tabindex', '0');
    await userEvent.tab();
    chips[0]!.focus();
    expect(await screen.findByRole('tooltip')).toHaveTextContent('npxG / 90');
  });

  it('leads with the first key metric when the sort is a column, and says so', () => {
    view('?sort=minutes', undefined, striker(false));
    expect(screen.getByRole('columnheader', { name: 'Lead metric' })).toBeInTheDocument();
    expect(within(screen.getByTestId('player-row')).getByRole('meter')).toBeInTheDocument();
  });

  it('switches to the detailed view through the URL and back', async () => {
    const updates: string[] = [];
    view('?sort=np_goals&page=3', ({ queryString }) => updates.push(queryString));
    await userEvent.click(screen.getByRole('button', { name: 'Detailed' }));
    expect(updates.at(-1)).toContain('view=detailed');
    expect(updates.at(-1)).not.toContain('page=');
  });

  it('renders a slim card below md: a flex row with the lead figure on the right', () => {
    view('?sort=np_goals');
    const row = screen.getByTestId('player-row');
    expect(row.className).toContain('max-md:flex');
    expect(within(row).getByText(/Striker, age 24/)).toHaveClass('md:hidden');
    expect(screen.getByRole('table')).toBeInTheDocument();
  });

  it('keeps the detailed rows, with the "Sorted by" tag, under view=detailed', () => {
    view('?view=detailed&sort=np_goals');
    expect(within(screen.getByTestId('player-row')).getByText('Sorted by')).toBeInTheDocument();
  });
});

describe('ResultsTable role and compare hint', () => {
  it.each(['?sort=np_goals', '?sort=np_goals&view=detailed'])(
    'shows the role next to the position (%s)',
    (search) => {
      view(search, undefined, { ...striker(), role_label: 'Link-up target man' });
      expect(
        within(screen.getByTestId('player-row')).getByText('Link-up target man'),
      ).toBeInTheDocument();
    },
  );

  it('says in visible text why Compare is disabled until two players are chosen', async () => {
    view('?sort=np_goals');
    await userEvent.setup().click(screen.getByRole('checkbox', { name: /Jamie Vardy/ }));
    const hint = screen.getByText('Select 2 or 3 players to compare');
    expect(hint).toBeVisible();
    const button = screen.getByRole('button', { name: 'Compare selected' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-describedby', hint.id);
  });
});
