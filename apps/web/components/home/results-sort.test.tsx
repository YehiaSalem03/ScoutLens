import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import { NuqsTestingAdapter } from 'nuqs/adapters/testing';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { makePage, makeRow } from '@/test/factories';
import { ResultsTable } from './ResultsTable';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

function view(searchParams: string, row = makeRow(7, 'Jamie Vardy')) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <NuqsTestingAdapter searchParams={searchParams}>
      <QueryClientProvider client={client}>
        <ResultsTable dataVersion="v1" initialPage={makePage([row])} />
      </QueryClientProvider>
    </NuqsTestingAdapter>,
  );
}

describe('ResultsTable metric bars', () => {
  it('shows the figure beside the percentile on every bar', () => {
    view('?sort=minutes');
    const row = within(screen.getByTestId('player-row'));
    expect(row.getAllByRole('meter').length).toBeGreaterThan(0);
    expect(row.getByText('8 total · 0.40 per 90')).toBeInTheDocument();
  });

  it('puts the sort metric first, marked "Sorted by"', () => {
    const base = makeRow(7, 'Jamie Vardy');
    const row = {
      ...base,
      sort_metric: {
        metric_id: 'shots_per90',
        label: 'Shots / 90',
        unit: '',
        kind: 'per90' as const,
        polarity: 'higher_better' as const,
        total: 90,
        per90: 3.51,
        percentile: 97.2,
      },
    };
    view('?sort=shots_per90', row);
    const bars = within(screen.getByTestId('player-row')).getAllByRole('meter');
    expect(bars[0]).toHaveAccessibleName('Sorted by Shots / 90');
    expect(bars[0]).toHaveTextContent('Sorted by');
    expect(bars[0]).toHaveTextContent('90 total · 3.51 per 90');
    expect(bars[0]).toHaveTextContent('97');
  });

  it('shows the season total when sorted by a count such as assists', () => {
    const base = makeRow(7, 'Gerard Deulofeu');
    const row = {
      ...base,
      sort_metric: {
        metric_id: 'assists',
        label: 'Assists',
        unit: 'per 90',
        kind: 'per90' as const,
        polarity: 'higher_better' as const,
        total: 9,
        per90: 0.55,
        percentile: 99,
      },
    };
    view('?sort=assists', row);
    const bars = within(screen.getByTestId('player-row')).getAllByRole('meter');
    expect(bars[0]).toHaveTextContent('9 total · 0.55 per 90');
  });

  it('marks the key metric the list is sorted by when it is already a row', () => {
    view('?sort=npxg_per90');
    const bars = within(screen.getByTestId('player-row')).getAllByRole('meter');
    expect(bars[0]).toHaveTextContent('Sorted by');
  });
});
