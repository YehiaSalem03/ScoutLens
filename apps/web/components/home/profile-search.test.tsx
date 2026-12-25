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

const scoredRow = {
  ...makeRow(9, 'Ben Ball'),
  position_group: 'CB' as const,
  score: 78.4,
  matched: [
    {
      metric_id: 'progressive_passes',
      label: 'Progressive passes',
      percentile: 90,
      weight: 3,
      min: null,
    },
    { metric_id: 'interceptions', label: 'Interceptions', percentile: 66, weight: null, min: 60 },
  ],
};

function view(searchParams: string, onUrlUpdate?: OnUrlUpdateFunction, excluded = 0) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <NuqsTestingAdapter searchParams={searchParams} onUrlUpdate={onUrlUpdate} hasMemory>
      <QueryClientProvider client={client}>
        <ResultsTable
          dataVersion="v1"
          initialPage={makePage([scoredRow], { excluded_low_minutes: excluded, sort: 'score' })}
        />
      </QueryClientProvider>
    </NuqsTestingAdapter>,
  );
}

const SCORED = '?pos=CB&weights=progressive_passes:3,pass_completion_pct:2&min=interceptions:60';

describe('Start from a type', () => {
  it('groups all fourteen types by position when none is chosen', () => {
    view('');
    const all = screen.getByRole('group', { name: 'Player types' });
    expect(within(all).getAllByRole('button')).toHaveLength(14);
    expect(
      within(all)
        .getAllByRole('heading', { level: 4 })
        .map((h) => h.textContent),
    ).toEqual(['Centre-back', 'Full-back', 'Midfielder', 'Attacking mid / winger', 'Striker']);
    const strikers = within(all).getByRole('list', { name: 'Striker' });
    expect(within(strikers).getAllByRole('button')).toHaveLength(3);
  });

  it('shows only the types of the chosen position, with their descriptions', () => {
    view('?pos=DM_CM');
    const all = screen.getByRole('group', { name: 'Player types' });
    expect(within(all).getAllByRole('list')).toHaveLength(1);
    expect(within(all).getAllByRole('button')).toHaveLength(4);
    expect(
      within(all).getByRole('button', { name: /Deep playmaker.*forward passing/ }),
    ).toBeVisible();
  });

  it('says why there are no types for goalkeepers', () => {
    view('?pos=GK');
    const all = screen.getByRole('group', { name: 'Player types' });
    expect(within(all).queryByRole('button')).toBeNull();
    expect(screen.getByText(/There are no types for this position/)).toBeVisible();
  });

  it('chooses a type from the keyboard and keeps focus on it', async () => {
    view('');
    const button = screen.getByRole('button', { name: 'Creative striker' });
    button.focus();
    await userEvent.keyboard('{Enter}');
    expect(await screen.findByRole('button', { name: /Creative striker/ })).toHaveFocus();
    expect(button).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('button', { name: 'Aerial stopper' })).toBeNull();
  });

  it('writes position, weights, floors and minutes to the URL', async () => {
    const updates: string[] = [];
    view('', ({ queryString }) => updates.push(queryString));
    const list = screen.getByRole('list', { name: 'Striker' });
    await userEvent.click(within(list).getByRole('button', { name: /Poacher/ }));
    const url = new URLSearchParams(updates.at(-1));
    expect(url.get('pos')).toBe('ST');
    expect(url.get('weights')).toBe('np_goals:3,npxg:3,box_touches:2,np_shots:1');
    expect(url.get('min')).toBe('box_touches:50');
    expect(url.get('profile')).toBe('poacher');
  });

  it('marks the chosen type as pressed', () => {
    view('?pos=ST&weights=np_goals:3&profile=poacher');
    expect(screen.getByRole('button', { name: /Poacher/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /Pressing forward/ })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });
});

describe('criteria chips', () => {
  it('shows a stepper for each weight and edits it in the URL', async () => {
    const updates: string[] = [];
    view(SCORED, ({ queryString }) => updates.push(queryString));
    await userEvent.click(
      screen.getByRole('button', { name: 'Lower the weight of Progressive passes' }),
    );
    expect(new URLSearchParams(updates.at(-1)).get('weights')).toBe(
      'progressive_passes:2,pass_completion_pct:2',
    );
    expect(
      screen.getByRole('button', { name: 'Raise the weight of Pass completion' }),
    ).toBeEnabled();
  });

  it('removes a weight and a floor', async () => {
    const updates: string[] = [];
    view(SCORED, ({ queryString }) => updates.push(queryString));
    await userEvent.click(screen.getByRole('button', { name: 'Remove Pass completion' }));
    expect(new URLSearchParams(updates.at(-1)).get('weights')).toBe('progressive_passes:3');
    await userEvent.click(screen.getByRole('button', { name: 'Remove Interceptions' }));
    expect(new URLSearchParams(updates.at(-1)).get('min')).toBeNull();
  });

  it('edits a percentile floor on Enter, clamped to 0-99', async () => {
    const updates: string[] = [];
    view(SCORED, ({ queryString }) => updates.push(queryString));
    const input = screen.getByRole('spinbutton', { name: 'Minimum percentile for Interceptions' });
    await userEvent.clear(input);
    await userEvent.type(input, '150{Enter}');
    expect(new URLSearchParams(updates.at(-1)).get('min')).toBe('interceptions:99');
  });

  it('says how many players were left out, and clears every criterion', async () => {
    const updates: string[] = [];
    view(SCORED, ({ queryString }) => updates.push(queryString), 4);
    expect(screen.getByTestId('criteria-excluded')).toHaveTextContent('4 players are left out');
    await userEvent.click(screen.getByRole('button', { name: 'Clear criteria' }));
    const url = new URLSearchParams(updates.at(-1));
    expect(url.get('weights')).toBeNull();
    expect(url.get('min')).toBeNull();
  });

  it('opens the reasons behind a type', async () => {
    view(
      '?pos=ST&weights=np_goals:3,npxg:3,box_touches:2,np_shots:1&min=box_touches:50&profile=poacher',
    );
    const toggle = screen.getByRole('button', { name: 'How this type is built' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(/A poacher lives in the penalty area/)).toBeVisible();
    expect(screen.queryByText(/You have changed this type/)).toBeNull();
  });

  it('is absent when no criteria are set', () => {
    view('?pos=CB');
    expect(screen.queryByRole('region', { name: 'Search criteria' })).toBeNull();
  });
});

describe('scored table', () => {
  it('adds a sortable Score column and shows the matched metrics instead of key metrics', () => {
    view(SCORED);
    const header = screen.getByRole('columnheader', { name: /Score/ });
    expect(header).toHaveAttribute('aria-sort', 'descending');
    const row = within(screen.getByTestId('player-row'));
    expect(row.getByRole('meter')).toHaveAccessibleName('Sorted by Score');
    expect(row.getByRole('meter')).toHaveTextContent('78');
    const chips = row
      .getAllByRole('img')
      .filter((e) => e.getAttribute('aria-label')?.includes('percentile'));
    expect(chips).toHaveLength(2);
    expect(chips[0]).toHaveAccessibleName('Progressive passes: 90th percentile, weight 3');
  });

  it('has no Score column without criteria', () => {
    view('?pos=CB');
    expect(screen.queryByRole('columnheader', { name: /Score/ })).toBeNull();
  });

  it('drops the weights when the position changes, since percentiles are per position', async () => {
    const updates: string[] = [];
    view(SCORED, ({ queryString }) => updates.push(queryString));
    await userEvent.click(screen.getByRole('button', { name: 'Striker' }));
    const url = new URLSearchParams(updates.at(-1));
    expect(url.get('pos')).toBe('ST');
    expect(url.get('weights')).toBeNull();
    expect(url.get('min')).toBeNull();
  });
});
