import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LeagueTable } from '@/lib/api';
import { makeRow } from '@/test/factories';
import { leagueStory } from '@/components/team/league-story';
import { HomeBoard } from './HomeBoard';
import { Spotlight } from './Spotlight';
import { pickSpotlight } from './spotlight-picks';

const postChat = vi.fn();
vi.mock('@/lib/api', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  postChat: (...a: unknown[]) => postChat(...a),
}));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const goals = (id: number, name: string, total: number) =>
  makeRow(id, name, {
    key_metrics: [
      {
        metric_id: 'np_goals',
        label: 'Non-penalty goals',
        unit: '',
        kind: 'per90',
        polarity: 'higher_better',
        total,
        per90: 0.6,
        percentile: 99,
      },
    ],
  });

const spotlight = pickSpotlight([
  goals(7, 'Jamie Vardy', 24),
  goals(8, 'Harry Kane', 21),
  goals(9, 'Sergio Aguero', 19),
]);

/** jsdom has no IntersectionObserver, which the in-view animations ask for; nothing scrolls in these tests. */
class IdleObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}

beforeEach(() => {
  postChat.mockReset();
  vi.stubGlobal('IntersectionObserver', IdleObserver);
});
afterEach(() => vi.unstubAllGlobals());

describe('Spotlight', () => {
  it('lists the top scorers as magnets that link to their profiles with the goal count', () => {
    render(<Spotlight players={spotlight} comp="2/27" />);
    expect(screen.getByRole('heading', { name: 'Most non-penalty goals' })).toBeInTheDocument();
    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(3);
    expect(links[0]).toHaveAttribute('href', '/players/7?comp=2%2F27');
    expect(links[0]).toHaveTextContent('Jamie Vardy');
    expect(links[0]).toHaveTextContent('24 non-penalty goals');
    // The magnet is a picture of the name beside it, so it is not read twice.
    expect(links[0]!.querySelector('[aria-hidden="true"]')).not.toBeNull();
    expect(links[0]).toHaveAccessibleName(/^Jamie Vardy/);
  });

  it('renders nothing without players', () => {
    const { container } = render(<Spotlight players={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('HomeBoard', () => {
  const rows = [
    { team_id: 4, name: 'Leicester City', pts: 81, xpts: 65.8, points_left: -15.2 },
    { team_id: 5, name: 'Aston Villa', pts: 17, xpts: 29.4, points_left: 12.4 },
  ] as LeagueTable['rows'];

  it.each([
    ['beside the story link', leagueStory(rows)],
    ['under the fallback text', null],
  ])('places the tour button %s', (_, story) => {
    render(
      <HomeBoard
        compName={null}
        story={story}
        spotlight={[]}
        match={null}
        counts={{ players: null, teams: null, matches: null }}
        tour={<button type="button">Tour</button>}
      />,
    );
    const button = screen.getByRole('button', { name: 'Tour' });
    expect(button.closest('[data-tour="headline"]')).not.toBeNull();
    expect(button.parentElement).toHaveTextContent(
      story ? 'See how Leicester City did it' : 'Tour',
    );
  });

  it('opens on the league story, the spotlight and the start-here path', () => {
    render(
      <HomeBoard
        compName="Premier League 2015/2016"
        comp="2/27"
        story={leagueStory(rows)}
        spotlight={spotlight}
        match={{ id: 55, home: 'Arsenal', away: 'Leicester City', score: '2-5' }}
        counts={{ players: 530, teams: 20, matches: 380 }}
      />,
    );
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Leicester City beat their chances by 15.2 points',
    );
    expect(
      screen.getByRole('img', { name: 'Leicester City: 81 points won, 65.8 expected points' }),
    ).toBeInTheDocument();
    const how = screen.getByRole('link', { name: 'See how Leicester City did it' });
    expect(how.querySelector('svg')).toBeNull();
    expect(how).toHaveAttribute('href', '/teams/4?comp=2%2F27');
    expect(screen.getByRole('link', { name: 'Or compare the top three' })).toHaveAttribute(
      'href',
      '/compare?ids=7,8,9&comp=2%2F27',
    );
    expect(screen.getByRole('link', { name: 'Play the match' })).toHaveAttribute(
      'href',
      '/matches/55/replay',
    );
    expect(screen.getByRole('button', { name: 'Show the answer' })).toBeInTheDocument();
    expect(screen.getByTestId('home-stats')).toHaveTextContent('Players');
  });

  it('draws a lit, decorative pitch with the source line when there is no shot data', () => {
    render(
      <HomeBoard
        compName="Premier League 2015/2016"
        story={leagueStory(rows)}
        spotlight={spotlight}
        match={null}
        counts={{ players: 530, teams: 20, matches: 380 }}
      />,
    );
    const pitch = screen.getByTestId('hero-pitch');
    expect(pitch.querySelectorAll('svg[aria-hidden="true"]').length).toBeGreaterThan(0);
    expect(pitch.querySelector('[role="img"]')).toBeNull();
    expect(screen.getByText('StatsBomb open data, Premier League 2015/2016')).toBeInTheDocument();
    expect(screen.getByTestId('home-stats')).toHaveTextContent('530');
  });

  it('still opens on a sentence when nothing could be loaded', () => {
    render(
      <HomeBoard
        compName={null}
        story={null}
        spotlight={[]}
        match={null}
        counts={{ players: null, teams: null, matches: null }}
      />,
    );
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Open football data, read like a scout',
    );
    expect(screen.queryByTestId('home-stats')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'Or compare the top three' }),
    ).not.toBeInTheDocument();
  });

  it('asks the suggested question and shows the checked answer in place', async () => {
    postChat.mockResolvedValue({
      text: 'Leicester won 15.2 points more than their chances were worth.',
      template: '',
      facts: [],
      insight_source: 'deterministic',
      evidenced: false,
      caveats: [],
      cards: [],
      tools_used: [],
    });
    render(
      <HomeBoard
        compName={null}
        story={leagueStory(rows)}
        spotlight={[]}
        match={null}
        counts={{ players: null, teams: null, matches: null }}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Show the answer' }));
    await waitFor(() =>
      expect(screen.getByTestId('home-ask-answer')).toHaveTextContent('15.2 points more'),
    );
    expect(postChat).toHaveBeenCalledWith(
      [{ role: 'user', content: 'Did Leicester City over or under perform their chances?' }],
      undefined,
      'season',
    );
    expect(screen.getByRole('button', { name: 'Continue in Scout Desk' })).toBeInTheDocument();
  });
});
