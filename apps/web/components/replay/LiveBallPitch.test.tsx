import { render, screen, waitFor } from '@testing-library/react';
import { domAnimation, LazyMotion } from 'motion/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReplayFrame } from '@/lib/api';
import { LiveBallPitch } from './LiveBallPitch';
import type { ReplaySpeed } from './replay-speed';

type Event = ReplayFrame['event'];
function frame(
  idx: number,
  over: Omit<Partial<ReplayFrame>, 'event'> & { event?: Partial<Event> } = {},
): ReplayFrame {
  const { event, ...rest } = over;
  return {
    idx,
    period: 1,
    minute: idx,
    second: 5,
    t_ms: idx * 60_000,
    event: {
      type: 'Pass',
      outcome: null,
      team_id: 1,
      side: 'home',
      player_id: 10,
      player_name: 'Ann',
      key_pass_player_id: null,
      x: 50,
      y: 40,
      end_x: 60,
      end_y: 40,
      xg: null,
      xt_added: null,
      aerial_won: false,
      aerial_lost: false,
      counterpress: false,
      ...event,
    },
    score: { home: 0, away: 0 },
    xg: { home: 0, away: 0 },
    momentum: { home: 0, away: 0 },
    sub_impact: null,
    final: false,
    ...rest,
  };
}

const names = { home: 'Alpha', away: 'Beta' };

function Wrap({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={domAnimation} strict>
      {children}
    </LazyMotion>
  );
}

function Pitch({ frames, speed = 5 }: { frames: readonly ReplayFrame[]; speed?: ReplaySpeed }) {
  return (
    <Wrap>
      <LiveBallPitch frames={frames} speed={speed} teamNames={names} />
    </Wrap>
  );
}

function media(reduced: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduced && query.includes('prefers-reduced-motion'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

/** jsdom has no IntersectionObserver; the pitch counts as on screen only when a test says so. */
let onScreen = false;
class FakeObserver {
  constructor(private cb: IntersectionObserverCallback) {}
  observe(el: Element) {
    if (!onScreen) return;
    queueMicrotask(() =>
      this.cb(
        [{ isIntersecting: true, intersectionRatio: 1, target: el } as IntersectionObserverEntry],
        this as unknown as IntersectionObserver,
      ),
    );
  }
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}

beforeEach(() => vi.stubGlobal('IntersectionObserver', FakeObserver));
afterEach(() => {
  onScreen = false;
  vi.unstubAllGlobals();
});

const pass = frame(1, { event: { type: 'Pass', x: 50, y: 40, end_x: 70, end_y: 30 } });
const shot = frame(2, {
  minute: 12,
  second: 3,
  event: {
    type: 'Shot',
    outcome: 'Saved',
    xg: 0.25,
    x: 105,
    y: 38,
    end_x: null,
    end_y: null,
    player_name: 'Cal',
  },
});
const goal = frame(3, {
  minute: 14,
  event: {
    type: 'Shot',
    outcome: 'Goal',
    xg: 0.4,
    x: 108,
    y: 40,
    end_x: null,
    end_y: null,
    player_name: 'Ann',
  },
});

describe('LiveBallPitch', () => {
  it('leaves the ball at the newest event when motion is reduced, and draws a dot per shot', () => {
    media(true);
    onScreen = true;
    render(<Pitch frames={[pass, shot, goal]} />);
    const ball = screen.getByTestId('live-ball');
    expect(ball).toHaveAttribute('data-x', '108');
    expect(ball).toHaveAttribute('data-y', '40');
    expect(screen.getAllByTestId('live-shot')).toHaveLength(2);
    expect(screen.queryByTestId('goal-moment')).not.toBeInTheDocument();
  });

  it('keeps the ball at the newest event while the pitch is off screen', () => {
    media(false);
    render(<Pitch frames={[pass]} />);
    expect(screen.getByTestId('live-ball')).toHaveAttribute('data-x', '50');
    expect(screen.getByTestId('live-ball')).toHaveAttribute('data-y', '40');
  });

  it('names the newest event for a screen reader and is not a live region', () => {
    media(true);
    render(<Pitch frames={[pass, shot]} />);
    const svg = screen.getByRole('img', { name: /Live pitch/ });
    expect(svg).toHaveAttribute(
      'aria-label',
      'Live pitch. Latest event at 12:03: Shot, Cal, Alpha.',
    );
    expect(svg).not.toHaveAttribute('aria-live');
    expect(screen.getByTestId('live-pitch').querySelector('[aria-live]')).toBeNull();
  });

  it('says so, and draws no ball, before the first event', () => {
    media(true);
    render(<Pitch frames={[]} />);
    expect(screen.getByRole('img', { name: 'Live pitch. No events yet.' })).toBeInTheDocument();
    expect(screen.queryByTestId('live-ball')).not.toBeInTheDocument();
  });

  it('rings a goal in the handle colour and keeps other shots plain', () => {
    media(true);
    render(<Pitch frames={[shot, goal]} />);
    const [plain, scored] = screen.getAllByTestId('live-shot');
    expect(plain?.querySelectorAll('circle')[1]).toHaveAttribute('stroke', 'var(--magnet-red)');
    expect(scored?.querySelectorAll('circle')[1]).toHaveAttribute('stroke', 'var(--handle)');
  });

  it('keeps the ball where it was when the newest event has no place on the pitch', () => {
    media(true);
    const sub = frame(4, { event: { type: 'Substitution', x: null, y: null } });
    render(<Pitch frames={[pass, sub]} />);
    expect(screen.getByTestId('live-ball')).toHaveAttribute('data-x', '50');
  });

  it('flies the ball to the end of the move while it is on screen, and draws no trails at 20x', async () => {
    media(false);
    onScreen = true;
    const { container, rerender } = render(<Pitch frames={[pass]} speed={5} />);
    await waitFor(() => expect(screen.getByTestId('live-ball')).toHaveAttribute('data-x', '70'));
    expect(container.querySelectorAll('path').length).toBeGreaterThan(0);
    rerender(<Pitch frames={[pass]} speed={20} />);
    expect(container.querySelectorAll('path')).toHaveLength(0);
  });

  it('plays the goal moment once for a new goal, and not for one already on the board', async () => {
    media(false);
    onScreen = true;
    const { rerender } = render(<Pitch frames={[goal]} />);
    await waitFor(() => expect(screen.getByTestId('live-ball')).toHaveAttribute('data-x', '108'));
    expect(screen.queryByTestId('goal-moment')).not.toBeInTheDocument();

    const second = frame(9, {
      minute: 60,
      event: {
        type: 'Shot',
        outcome: 'Goal',
        side: 'away',
        x: 12,
        y: 40,
        end_x: null,
        end_y: null,
      },
    });
    rerender(<Pitch frames={[goal, second]} />);
    await waitFor(() => expect(screen.getByTestId('goal-moment')).toBeInTheDocument());
  });
});
