import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NuqsTestingAdapter } from 'nuqs/adapters/testing';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { MatchSummary } from '@/lib/api';
import { FIRST_WEEKS, MatchList, WEEK_STEP } from './MatchList';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

/** Two matches a week for 12 consecutive weeks, team 1 in every one of them. */
const matches: MatchSummary[] = Array.from({ length: 24 }, (_, i) => {
  const day = new Date(Date.UTC(2015, 7, 3 + Math.floor(i / 2) * 7 + (i % 2)));
  return {
    match_id: i + 1,
    comp_season: '2/27',
    match_date: day.toISOString().slice(0, 10),
    stage: null,
    home: { team_id: i % 2 === 0 ? 1 : 2, name: i % 2 === 0 ? 'Alpha' : 'Beta' },
    away: { team_id: i % 2 === 0 ? 3 : 1, name: i % 2 === 0 ? 'Gamma' : 'Alpha' },
    home_score: 1,
    away_score: 0,
  } as MatchSummary;
});

function view(searchParams = '') {
  return render(
    <NuqsTestingAdapter searchParams={searchParams}>
      <MatchList matches={matches} />
    </NuqsTestingAdapter>,
  );
}

describe('MatchList paging', () => {
  it('opens on the latest weeks and says how many of the matches it shows', () => {
    view();
    expect(screen.getAllByTestId('match-row')).toHaveLength(FIRST_WEEKS * 2);
    expect(screen.getByRole('status')).toHaveTextContent('Showing 4 of 24 matches');
  });

  it('adds weeks in steps until all are shown, then drops the button and the "of"', async () => {
    view();
    await userEvent.click(screen.getByRole('button', { name: 'Show earlier weeks' }));
    expect(screen.getAllByTestId('match-row')).toHaveLength((FIRST_WEEKS + WEEK_STEP) * 2);
    expect(screen.getByRole('status')).toHaveTextContent('Showing 12 of 24 matches');
    await userEvent.click(screen.getByRole('button', { name: 'Show earlier weeks' }));
    expect(screen.getAllByTestId('match-row')).toHaveLength(20);
    await userEvent.click(screen.getByRole('button', { name: 'Show earlier weeks' }));
    expect(screen.getAllByTestId('match-row')).toHaveLength(24);
    expect(screen.queryByRole('button', { name: 'Show earlier weeks' })).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('24 matches');
  });

  it('shows one team in full, whatever the weeks setting', () => {
    view('?team=1');
    expect(screen.getAllByTestId('match-row')).toHaveLength(24);
    expect(screen.queryByRole('button', { name: 'Show earlier weeks' })).toBeNull();
  });
});
