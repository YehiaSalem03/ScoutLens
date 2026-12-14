import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { MatchSummary } from '@/lib/api';
import { FixtureStrip } from './FixtureStrip';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const match = (over: Partial<MatchSummary> = {}): MatchSummary =>
  ({
    match_id: 7,
    comp_season: '2/27',
    match_date: '2015-08-08',
    stage: null,
    home: { team_id: 1, name: 'Leicester City' },
    away: { team_id: 2, name: 'Sunderland' },
    home_score: 4,
    away_score: 2,
    ...over,
  }) as MatchSummary;

describe('FixtureStrip', () => {
  it('is one link to the replay, named with the result and the day', () => {
    render(
      <ul>
        <FixtureStrip match={match()} />
      </ul>,
    );
    const link = screen.getByRole('link', {
      name: 'Replay Leicester City 4, Sunderland 2, Sat 8 Aug',
    });
    expect(link).toHaveAttribute('href', '/matches/7/replay?comp=2%2F27');
    expect(screen.getByTestId('match-row')).toContainElement(link);
  });

  it('shows "v" and says no score for a match without one', () => {
    render(
      <ul>
        <FixtureStrip match={match({ home_score: null, away_score: null })} />
      </ul>,
    );
    expect(
      screen.getByRole('link', { name: 'Replay Leicester City v Sunderland, Sat 8 Aug' }),
    ).toBeInTheDocument();
    expect(screen.getByText('v')).toBeInTheDocument();
  });
});
