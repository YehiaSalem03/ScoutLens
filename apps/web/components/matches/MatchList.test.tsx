import { render, screen } from '@testing-library/react';
import { NuqsTestingAdapter } from 'nuqs/adapters/testing';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { MatchSummary } from '@/lib/api';
import { FIRST_WEEKS, MatchList, parseWeeks, WEEK_STEP } from './MatchList';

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

function view(props: { team?: number | null; weeks?: number; comp?: string } = {}) {
  return render(
    <NuqsTestingAdapter>
      <MatchList
        matches={matches}
        team={props.team ?? null}
        weeks={props.weeks ?? FIRST_WEEKS}
        comp={props.comp}
      />
    </NuqsTestingAdapter>,
  );
}

describe('MatchList paging', () => {
  it('opens on the latest weeks and says how many of the matches it shows', () => {
    view();
    expect(screen.getAllByTestId('match-row')).toHaveLength(FIRST_WEEKS * 2);
    expect(screen.getByRole('status')).toHaveTextContent('Showing 4 of 24 matches');
    // The newest weeks come first.
    expect(screen.getAllByRole('heading', { level: 2 })[0]).toHaveTextContent(
      'Week of 19 Oct 2015',
    );
  });

  it('adds weeks in steps through a link that keeps the competition', () => {
    view({ weeks: FIRST_WEEKS + WEEK_STEP, comp: '2/27' });
    expect(screen.getAllByTestId('match-row')).toHaveLength((FIRST_WEEKS + WEEK_STEP) * 2);
    expect(screen.getByRole('status')).toHaveTextContent('Showing 12 of 24 matches');
    expect(screen.getByRole('link', { name: 'Show earlier weeks' })).toHaveAttribute(
      'href',
      `/matches?weeks=${FIRST_WEEKS + 2 * WEEK_STEP}&comp=2%2F27`,
    );
  });

  it('drops the link and the "of" once every week is shown', () => {
    view({ weeks: 12 });
    expect(screen.getAllByTestId('match-row')).toHaveLength(24);
    expect(screen.queryByRole('link', { name: 'Show earlier weeks' })).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('24 matches');
  });

  it('shows one team in full, whatever the weeks setting', () => {
    view({ team: 1 });
    expect(screen.getAllByTestId('match-row')).toHaveLength(24);
    expect(screen.queryByRole('link', { name: 'Show earlier weeks' })).toBeNull();
  });

  it('reads ?weeks= and falls back to the first page for anything else', () => {
    expect(parseWeeks('10')).toBe(10);
    expect(parseWeeks('1')).toBe(FIRST_WEEKS);
    expect(parseWeeks('x')).toBe(FIRST_WEEKS);
    expect(parseWeeks(undefined)).toBe(FIRST_WEEKS);
  });
});
