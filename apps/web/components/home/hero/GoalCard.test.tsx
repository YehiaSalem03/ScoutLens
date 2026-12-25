import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { GoalCard } from './GoalCard';
import type { ShotCard } from './hero-data';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const goal: ShotCard = {
  minute: 58,
  xg: 0.72,
  outcome: 'Goal',
  bodyPart: 'Right Foot',
  isGoal: true,
  match: {
    matchId: 3754058,
    week: 10,
    date: '24 Oct 2015',
    home: 'Leicester City',
    away: 'Crystal Palace',
    homeScore: 1,
    awayScore: 0,
    opponent: 'Crystal Palace',
    venue: 'home',
  },
  replayHref: '/matches/3754058/replay?moment=412',
};

describe('GoalCard', () => {
  it('shows the match, the chance and a way to watch the goal', async () => {
    const onWatch = vi.fn();
    render(<GoalCard card={goal} previewed={false} onWatch={onWatch} />);
    expect(screen.getByText('vs Crystal Palace (home)')).toBeInTheDocument();
    expect(screen.getByText('Leicester City 1-0 Crystal Palace')).toBeInTheDocument();
    expect(screen.getByText('Gameweek 10 · 24 Oct 2015')).toBeInTheDocument();
    expect(screen.getByText('58th minute · xG 0.72 · right foot')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Watch the goal' }));
    expect(onWatch).toHaveBeenCalledOnce();
    // The replay opens only after the preview has played.
    expect(screen.queryByRole('link', { name: 'See how it was scored' })).toBeNull();
  });

  it('offers the full replay once the preview has played', () => {
    render(<GoalCard card={goal} previewed onWatch={() => {}} />);
    expect(screen.getByRole('link', { name: 'See how it was scored' })).toHaveAttribute(
      'href',
      '/matches/3754058/replay?moment=412',
    );
  });

  it('shows only the chance when the match is unknown, never a guess', () => {
    render(
      <GoalCard card={{ ...goal, match: null, replayHref: null }} previewed onWatch={() => {}} />,
    );
    expect(screen.queryByText(/^vs /)).toBeNull();
    expect(screen.queryByText(/Gameweek/)).toBeNull();
    expect(screen.getByText('58th minute · xG 0.72 · right foot')).toBeInTheDocument();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('says the first minute for a shot in minute 0', () => {
    render(<GoalCard card={{ ...goal, minute: 0 }} previewed onWatch={() => {}} />);
    expect(screen.getByText('first minute · xG 0.72 · right foot')).toBeInTheDocument();
  });

  it('keeps a missed shot light: minute, xG and outcome, no replay', () => {
    render(
      <GoalCard
        card={{ ...goal, isGoal: false, outcome: 'Saved', replayHref: null }}
        previewed
        onWatch={() => {}}
      />,
    );
    expect(screen.getByText('Saved')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });
});
