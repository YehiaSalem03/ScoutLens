import { render, screen } from '@testing-library/react';
import { NuqsTestingAdapter } from 'nuqs/adapters/testing';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { MatchSummary } from '@/lib/api';
import { FIRST_GAMEWEEKS, GAMEWEEK_STEP, MatchList, parseGameweeks } from './MatchList';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

/** Two matches a gameweek for 12 gameweeks, team 1 in every one of them. */
const matches: MatchSummary[] = Array.from({ length: 24 }, (_, i) => {
  const day = new Date(Date.UTC(2015, 7, 3 + Math.floor(i / 2) * 7 + (i % 2)));
  return {
    match_id: i + 1,
    comp_season: '2/27',
    match_date: day.toISOString().slice(0, 10),
    stage: null,
    match_week: Math.floor(i / 2) + 1,
    home: { team_id: i % 2 === 0 ? 1 : 2, name: i % 2 === 0 ? 'Alpha' : 'Beta' },
    away: { team_id: i % 2 === 0 ? 3 : 1, name: i % 2 === 0 ? 'Gamma' : 'Alpha' },
    home_score: 1,
    away_score: 0,
  } as MatchSummary;
});

function view(props: { team?: number | null; gameweeks?: number; comp?: string } = {}) {
  return render(
    <NuqsTestingAdapter>
      <MatchList
        matches={matches}
        team={props.team ?? null}
        gameweeks={props.gameweeks ?? FIRST_GAMEWEEKS}
        comp={props.comp}
      />
    </NuqsTestingAdapter>,
  );
}

describe('MatchList paging', () => {
  it('opens on the latest gameweeks and says how many of the matches it shows', () => {
    view();
    expect(screen.getAllByTestId('match-row')).toHaveLength(FIRST_GAMEWEEKS * 2);
    expect(screen.getByRole('status')).toHaveTextContent('Showing 4 of 24 matches');
    // The latest gameweek comes first.
    expect(screen.getAllByRole('heading', { level: 2 })[0]).toHaveTextContent('Gameweek 12');
  });

  it('adds gameweeks in steps through a link that keeps the competition', () => {
    view({ gameweeks: FIRST_GAMEWEEKS + GAMEWEEK_STEP, comp: '2/27' });
    expect(screen.getAllByTestId('match-row')).toHaveLength((FIRST_GAMEWEEKS + GAMEWEEK_STEP) * 2);
    expect(screen.getByRole('status')).toHaveTextContent('Showing 12 of 24 matches');
    expect(screen.getByRole('link', { name: 'Show earlier gameweeks' })).toHaveAttribute(
      'href',
      `/matches?gw=${FIRST_GAMEWEEKS + 2 * GAMEWEEK_STEP}&comp=2%2F27`,
    );
  });

  it('drops the link and the "of" once every gameweek is shown', () => {
    view({ gameweeks: 12 });
    expect(screen.getAllByTestId('match-row')).toHaveLength(24);
    expect(screen.queryByRole('link', { name: 'Show earlier gameweeks' })).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('24 matches');
  });

  it('shows one team in full, whatever the gameweeks setting', () => {
    view({ team: 1 });
    expect(screen.getAllByTestId('match-row')).toHaveLength(24);
    expect(screen.queryByRole('link', { name: 'Show earlier gameweeks' })).toBeNull();
  });

  it('reads ?gw= and falls back to the first page for anything else', () => {
    expect(parseGameweeks('10')).toBe(10);
    expect(parseGameweeks('1')).toBe(FIRST_GAMEWEEKS);
    expect(parseGameweeks('x')).toBe(FIRST_GAMEWEEKS);
    expect(parseGameweeks(undefined)).toBe(FIRST_GAMEWEEKS);
  });

  it('puts a postponed game in its official gameweek with its real date in full', () => {
    const late = { ...matches[0]!, match_id: 99, match_week: 12, match_date: '2016-03-02' };
    render(
      <NuqsTestingAdapter>
        <MatchList matches={[...matches, late]} team={null} gameweeks={1} />
      </NuqsTestingAdapter>,
    );
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(1);
    expect(screen.getAllByTestId('match-row')).toHaveLength(3);
    expect(screen.getByText('Wed 2 Mar 2016')).toBeInTheDocument();
  });
});
