import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { NuqsTestingAdapter } from 'nuqs/adapters/testing';
import { describe, expect, it, vi } from 'vitest';
import type { MatchDetail } from '@/lib/api';
import { FinalScore, LineupBoards } from './LineupBoard';
import { PreKickoff } from './PreKickoff';
import { ReplayView } from './ReplayView';
import { layoutXi, startingXi, type LineupPlayer } from './xi-layout';

vi.mock('@number-flow/react', () => ({
  default: (props: { value: number }) => {
    const Host = 'number-flow-react' as unknown as React.ElementType;
    return <Host data-value={props.value} />;
  },
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const GROUPS: LineupPlayer['position_group'][] = [
  'GK',
  'FB',
  'CB',
  'CB',
  'FB',
  'DM_CM',
  'DM_CM',
  'AM_W',
  'AM_W',
  'AM_W',
  'ST',
];

function xi(prefix: string, base: number, started = true): LineupPlayer[] {
  return GROUPS.map((position_group, i) => ({
    player_id: base + i,
    name: `${prefix} Player${i}`,
    nickname: null,
    started,
    minutes: 90,
    position_group,
    position: null,
  }));
}

const match: MatchDetail = {
  match_id: 9,
  comp_season: '2/27',
  match_date: '2016-01-02',
  stage: null,
  match_week: null,
  home: { team_id: 1, name: 'Alpha' },
  away: { team_id: 2, name: 'Beta' },
  home_score: 3,
  away_score: 1,
  competition_name: null,
  season_name: null,
  duration_ms: 5_400_000,
  lineups: {
    home: [...xi('Alpha', 100), { ...xi('Alpha', 200)[0]!, name: 'Alpha Bench', started: false }],
    away: xi('Beta', 300),
  },
  formations: { home: null, away: null },
  substitutions: [],
  replay_enabled: true,
};

describe('layoutXi', () => {
  it('takes the eleven who started and stands them in lines, forwards at the top', () => {
    const placed = layoutXi(match.lineups.home);
    expect(placed).toHaveLength(11);
    expect(startingXi(match.lineups.home).map((p) => p.name)).not.toContain('Alpha Bench');
    const y = (g: string) => placed.find((p) => p.player.position_group === g)!.y;
    expect(y('ST')).toBeLessThan(y('AM_W'));
    expect(y('AM_W')).toBeLessThan(y('DM_CM'));
    expect(y('DM_CM')).toBeLessThan(y('CB'));
    expect(y('CB')).toBeLessThan(y('GK'));
    // A back four reads as one line, full-backs on the outside.
    const back = placed.filter((p) => ['CB', 'FB'].includes(p.player.position_group ?? ''));
    const ordered = [...back].sort((a, b) => a.x - b.x).map((p) => p.player.position_group);
    expect(ordered).toEqual(['FB', 'CB', 'CB', 'FB']);
  });

  it('falls back to the first eleven listed when nobody is marked as a starter', () => {
    const none = xi('Gamma', 400, false);
    expect(startingXi(none)).toHaveLength(11);
  });
});

const FOUR_FOUR_TWO = [
  'Goalkeeper',
  'Right Back',
  'Right Center Back',
  'Left Center Back',
  'Left Back',
  'Right Midfield',
  'Right Center Midfield',
  'Left Center Midfield',
  'Left Midfield',
  'Right Center Forward',
  'Left Center Forward',
];

function withPositions(players: LineupPlayer[], positions: string[]): LineupPlayer[] {
  return players.map((p, i) => ({ ...p, position: positions[i] ?? null }));
}

describe('layoutXi by position', () => {
  const placed = layoutXi(withPositions(xi('Alpha', 100), FOUR_FOUR_TWO));
  const at = (position: string) => placed.find((p) => p.player.position === position)!;

  it('puts each side of the pitch on the side the position names', () => {
    expect(at('Left Back').x).toBeLessThan(at('Right Back').x);
    expect(at('Left Midfield').x).toBeLessThan(at('Right Midfield').x);
    expect(at('Left Center Forward').x).toBeLessThan(at('Right Center Forward').x);
    expect(at('Goalkeeper').y).toBeGreaterThan(at('Left Back').y);
    expect(at('Left Center Forward').y).toBeLessThan(at('Left Midfield').y);
  });

  it('falls back to the standard shape when a starter has no known position', () => {
    const partial = withPositions(xi('Alpha', 100), [...FOUR_FOUR_TWO.slice(0, 10), 'Substitute']);
    const out = layoutXi(partial);
    expect(out).toHaveLength(11);
    expect(out.find((p) => p.player.position_group === 'GK')!.y).toBe(90);
  });

  it('falls back when two starters would stand on the same spot', () => {
    const doubled = withPositions(xi('Alpha', 100), [...FOUR_FOUR_TWO.slice(0, 10), 'Left Back']);
    expect(layoutXi(doubled).find((p) => p.player.position_group === 'GK')!.y).toBe(90);
  });
});

describe('LineupBoards formation', () => {
  it("names each side's formation when the source gave one, and omits it otherwise", () => {
    const m: MatchDetail = {
      ...match,
      lineups: { home: withPositions(xi('Alpha', 100), FOUR_FOUR_TWO), away: xi('Beta', 300) },
      formations: { home: '4-4-2', away: null },
    };
    render(<LineupBoards match={m} />);
    const [home, away] = screen.getAllByTestId('prematch-team');
    expect(within(home!).getByTestId('prematch-formation')).toHaveTextContent('Formation 4-4-2');
    expect(within(away!).queryByTestId('prematch-formation')).toBeNull();
  });
});

function Kickoff({ match: m, onStart }: { match: MatchDetail; onStart: () => void }) {
  return (
    <PreKickoff
      score={<FinalScore match={m} />}
      boards={<LineupBoards match={m} />}
      speed={5}
      onSpeed={vi.fn()}
      onStart={onStart}
    />
  );
}

describe('PreKickoff', () => {
  it('shows both line-ups as magnets and the final score, with a way to start', async () => {
    const onStart = vi.fn();
    render(<Kickoff match={match} onStart={onStart} />);
    expect(
      screen.getByRole('region', { name: 'Final score: Alpha 3, Beta 1' }),
    ).toBeInTheDocument();
    expect(screen.getByTestId('prematch-score')).toHaveTextContent('31');
    const [home, away] = screen.getAllByTestId('prematch-team');
    expect(within(home!).getAllByRole('link')).toHaveLength(11);
    expect(within(away!).getAllByRole('link')).toHaveLength(11);
    expect(
      within(home!).getByRole('link', { name: 'Open profile of Alpha Player10' }),
    ).toHaveAttribute('href', '/players/110?comp=2%2F27');
    await userEvent.click(screen.getByRole('button', { name: 'Watch the full match' }));
    expect(onStart).toHaveBeenCalledOnce();
  });

  it('makes the name under each magnet part of the same single link', () => {
    render(<Kickoff match={match} onStart={vi.fn()} />);
    const [home] = screen.getAllByTestId('prematch-team');
    const link = within(home!).getByRole('link', { name: 'Open profile of Alpha Player10' });
    // The visible short name sits inside the link, so the label and the disc are one tab stop.
    expect(link).toHaveTextContent('Player10');
    expect(within(home!).getAllByRole('link')).toHaveLength(11);
  });

  it('drops every magnet in, both boards, without touching the links', () => {
    const { container } = render(<Kickoff match={match} onStart={vi.fn()} />);
    expect(container.querySelectorAll('[data-reveal]')).toHaveLength(22);
    const [home] = screen.getAllByTestId('prematch-team');
    expect(within(home!).getAllByRole('link')).toHaveLength(11);
  });

  it('gives the play button the soft pulse, for motion-safe visitors only', () => {
    render(<Kickoff match={match} onStart={vi.fn()} />);
    const button = screen.getByRole('button', { name: 'Watch the full match' });
    expect(button.className).toContain('motion-safe:animate-[sl-play-pulse');
    expect(button.className).not.toMatch(/(^|\s)animate-/);
  });

  it('says so when no score is recorded', () => {
    render(<Kickoff match={{ ...match, home_score: null, away_score: null }} onStart={vi.fn()} />);
    expect(screen.queryByTestId('prematch-score')).toBeNull();
    expect(screen.getByRole('region', { name: /No final score/ })).toBeInTheDocument();
  });

  it('opens no stream until play, then opens one at the chosen speed', async () => {
    const source = vi.fn(() => ({
      readyState: 0,
      onopen: null,
      onmessage: null,
      onerror: null,
      addEventListener: vi.fn(),
      close: vi.fn(),
    }));
    render(
      <NuqsTestingAdapter>
        <ReplayView
          match={match}
          factory={source}
          score={<FinalScore match={match} />}
          boards={<LineupBoards match={match} />}
        />
      </NuqsTestingAdapter>,
    );
    await userEvent.click(screen.getByRole('button', { name: '20×' }));
    expect(source).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Watch the full match' }));
    expect(source).toHaveBeenCalledOnce();
    expect(source).toHaveBeenCalledWith(expect.stringContaining('speed=20'));
    expect(screen.queryByTestId('pre-kickoff')).toBeNull();
  });

  it('opens a linked moment straight away, from that event', () => {
    const source = vi.fn(() => ({
      readyState: 0,
      onopen: null,
      onmessage: null,
      onerror: null,
      addEventListener: vi.fn(),
      close: vi.fn(),
    }));
    render(
      <NuqsTestingAdapter>
        <ReplayView
          match={match}
          factory={source}
          initialFrom={345}
          score={<FinalScore match={match} />}
          boards={<LineupBoards match={match} />}
        />
      </NuqsTestingAdapter>,
    );
    expect(screen.queryByTestId('pre-kickoff')).toBeNull();
    expect(source).toHaveBeenCalledWith(expect.stringContaining('from=345'));
  });
});
