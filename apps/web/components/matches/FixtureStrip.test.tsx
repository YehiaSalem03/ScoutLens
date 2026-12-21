import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MatchSummary } from '@/lib/api';
import { FixtureStrip } from './FixtureStrip';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

/** jsdom has no IntersectionObserver; nothing scrolls into view here. */
class IdleObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}
function media(reduced: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduced && query.includes('prefers-reduced-motion'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}
beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', IdleObserver);
  media(false);
});
afterEach(() => vi.unstubAllGlobals());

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

  it('carries a hidden Watch chip that the link name does not repeat', () => {
    render(
      <ul>
        <FixtureStrip match={match()} index={3} />
      </ul>,
    );
    const chip = screen.getByTestId('watch-chip');
    expect(chip).toHaveTextContent('Watch');
    expect(chip).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByRole('link', { name: /^Replay Leicester City 4/ })).toBeInTheDocument();
  });

  it('shows both score discs, home 4 and away 2, with reduced motion', () => {
    media(true);
    render(
      <ul>
        <FixtureStrip match={match()} index={3} />
      </ul>,
    );
    const row = screen.getByTestId('match-row');
    expect(row).toHaveTextContent('Leicester City42Sunderland');
    expect(row.querySelector('[style*="opacity: 0"]')).toBeNull();
  });
});
