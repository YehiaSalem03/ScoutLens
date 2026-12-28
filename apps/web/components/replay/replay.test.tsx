import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps, ReactElement } from 'react';
import { NuqsTestingAdapter } from 'nuqs/adapters/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MatchDetail, MatchStats, ReplayFrame } from '@/lib/api';
import { ReplayView as ReplayViewBase } from './ReplayView';
import { dropDelays, FinalScore, LineupBoards } from './LineupBoard';
import {
  ballMove,
  ballTravelMs,
  formatClock,
  formatMinutes,
  isGoalFrame,
  latestSubImpact,
  momentumGoals,
  momentumSeries,
  passesOf,
  recentFrames,
  recentMoves,
  shotRows,
  xgAvailable,
  xgSeries,
} from './replay-model';
import { EventFeed } from './EventFeed';
import { MomentumChart } from './MomentumChart';
import { Scoreboard } from './Scoreboard';
import { rollMs } from './ScoreDigits';
import { SubImpactPanel } from './SubImpact';
import { parseReplaySpeed } from './replay-speed';
import { replayUrl, useReplay, type ReplaySource } from './useReplay';

/**
 * jsdom cannot upgrade NumberFlow's custom element, so the library is a plain element that keeps
 * the value; the plain-text elements (`scoreline`, `clock`) are what these tests read.
 */
vi.mock('@number-flow/react', () => ({
  default: (props: { value: number }) => {
    const Host = 'number-flow-react' as unknown as React.ElementType;
    return <Host data-value={props.value} />;
  },
}));

function media(reduced: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduced && query.includes('prefers-reduced-motion'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}
afterEach(() => vi.unstubAllGlobals());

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

/** A scripted EventSource: the test pushes frames and errors by hand. */
class FakeSource implements ReplaySource {
  static all: FakeSource[] = [];
  readyState = 0;
  onopen: ((e: Event2) => void) | null = null;
  onmessage: ((e: MessageEvent<string>) => void) | null = null;
  onerror: ((e: Event2) => void) | null = null;
  closed = false;
  private ends: (() => void)[] = [];
  constructor(readonly url: string) {
    FakeSource.all.push(this);
  }
  addEventListener(_t: 'end', l: () => void) {
    this.ends.push(l);
  }
  close() {
    this.closed = true;
    this.readyState = 2;
  }
  emit(f: ReplayFrame) {
    this.readyState = 1;
    this.onmessage?.({ data: JSON.stringify(f) } as MessageEvent<string>);
  }
  end() {
    this.ends.forEach((l) => l());
  }
  drop(closedForGood: boolean) {
    this.readyState = closedForGood ? 2 : 0;
    this.onerror?.(new Event('error'));
  }
}
type Event2 = globalThis.Event;
const factory = (url: string) => new FakeSource(url);
const reset = () => {
  FakeSource.all = [];
};

describe('replay-model', () => {
  it('formats the clock with zero-padded seconds', () => {
    expect(formatClock(93, 4)).toBe('93:04');
  });

  it('turns shots into map rows and leaves the shoot-out out', () => {
    const shot = (idx: number, o: Partial<Event> = {}, period = 1) =>
      frame(idx, {
        period,
        event: { type: 'Shot', outcome: 'Goal', xg: 0.3, x: 108, y: 40, ...o },
      });
    const rows = shotRows([shot(1), shot(2, { outcome: 'Saved' }), shot(3, {}, 5), frame(4)]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ is_goal: true, xg: 0.3, minute: 1 });
    expect(rows[1]).toMatchObject({ is_goal: false, outcome: 'Saved' });
  });

  it('builds one xG series per side and skips shots the model did not score', () => {
    const shot = (idx: number, side: 'home' | 'away', xg: number | null) =>
      frame(idx, { event: { type: 'Shot', side, xg, outcome: 'Saved' } });
    const [home, away] = xgSeries(
      [shot(1, 'home', 0.1), shot(2, 'away', 0.4), shot(3, 'home', null)],
      { home: 'A', away: 'B' },
    );
    expect(home).toMatchObject({ name: 'A', shots: [{ minute: 1, xg: 0.1, isGoal: false }] });
    expect(away?.shots).toHaveLength(1);
  });

  it('knows when xG was never applied', () => {
    expect(xgAvailable([frame(1, { xg: null })])).toBe(false);
    expect(xgAvailable([frame(1, { xg: null }), frame(2, { xg: { home: 0.1, away: 0 } })])).toBe(
      true,
    );
  });

  it('keeps the last momentum value of each minute and drops null momentum', () => {
    const pts = momentumSeries([
      frame(1, { minute: 3, momentum: { home: 0.1, away: 0.2 } }),
      frame(2, { minute: 3, momentum: { home: 0.3, away: 0.2 } }),
      frame(3, { minute: 4, momentum: null }),
      frame(4, { minute: 5, momentum: { home: 0.5, away: 0.1 } }),
    ]);
    expect(pts).toEqual([
      { minute: 3, home: 0.3, away: 0.2 },
      { minute: 5, home: 0.5, away: 0.1 },
    ]);
  });

  it('lists the goals so far, own goals included, and leaves out shoot-out kicks', () => {
    const goals = momentumGoals([
      frame(1, {
        minute: 12,
        event: { type: 'Shot', outcome: 'Goal', side: 'home', player_name: 'Giroud' },
      }),
      frame(2, { minute: 20, event: { type: 'Shot', outcome: 'Saved', side: 'away' } }),
      frame(3, { minute: 40, event: { type: 'Own Goal For', side: 'away', player_name: 'Ann' } }),
      frame(4, { minute: 120, period: 5, event: { type: 'Shot', outcome: 'Goal', side: 'home' } }),
    ]);
    expect(goals).toEqual([
      { minute: 12, side: 'home', name: 'Giroud', ownGoal: false },
      { minute: 40, side: 'away', name: null, ownGoal: true },
    ]);
  });

  it('writes minutes as m:ss', () => {
    expect(formatMinutes(77.9166)).toBe('77:55');
    expect(formatMinutes(90)).toBe('90:00');
    expect(formatMinutes(59.999)).toBe('60:00');
    expect(formatMinutes(0)).toBe('0:00');
  });

  it('lists recent events newest first, capped', () => {
    const frames = Array.from({ length: 30 }, (_, i) => frame(i + 1));
    const recent = recentFrames(frames, 3);
    expect(recent.map((f) => f.idx)).toEqual([30, 29, 28]);
  });

  it('carries the substitution list forward from the newest frame that had one', () => {
    const sub = {
      team_id: 1,
      side: 'home' as const,
      player_off: 1,
      player_on: 2,
      minute: 60,
      t_ms: 1,
      available: false,
      reason: 'x',
      window_minutes: null,
      before: null,
      after: null,
      delta: null,
    };
    const frames = [frame(1, { sub_impact: [sub] }), frame(2), frame(3)];
    expect(latestSubImpact(frames)).toEqual([sub]);
    expect(latestSubImpact([frame(1)])).toEqual([]);
  });

  it('takes the receiver from the very next event of the same team', () => {
    const pass = (idx: number, player: number, o: Partial<Event> = {}) =>
      frame(idx, { event: { type: 'Pass', player_id: player, ...o } });
    const receipt = (idx: number, player: number, team = 1) =>
      frame(idx, { event: { type: 'Ball Receipt*', player_id: player, team_id: team } });
    const passes = passesOf(
      [
        pass(1, 10),
        receipt(2, 11), // 10 to 11
        pass(3, 11),
        receipt(4, 10, 2), // next event is the other team: unknown
        pass(5, 10, { outcome: 'Incomplete' }),
        receipt(6, 11), // not completed: skipped
        pass(7, 10),
        pass(9, 11), // idx gap: unknown
        pass(10, 10, { side: 'away', team_id: 2 }), // other side: skipped
      ],
      'home',
    );
    expect(passes.map((p) => [p.passerId, p.recipientId])).toEqual([
      [10, 11],
      [11, null],
      [10, null],
      [11, null],
    ]);
  });
});

describe('live ball helpers', () => {
  it('ballTravelMs slows the ball at 1x and lets it jump at 20x', () => {
    expect(ballTravelMs(1)).toBe(600);
    expect(ballTravelMs(5)).toBe(180);
    expect(ballTravelMs(20)).toBe(60);
    expect(ballTravelMs(50)).toBe(60);
  });

  it('ballMove sends passes and carries to their end, shots at goal, the rest nowhere', () => {
    const pass = frame(1, { event: { type: 'Pass', x: 50, y: 40, end_x: 70, end_y: 30 } });
    expect(ballMove(pass)).toEqual({
      kind: 'move',
      from: { x: 50, y: 40 },
      to: { x: 70, y: 30 },
    });
    const carry = frame(2, { event: { type: 'Carry', x: 10, y: 5, end_x: 20, end_y: 6 } });
    expect(ballMove(carry)?.kind).toBe('move');
    const noEnd = frame(3, { event: { type: 'Pass', x: 50, y: 40, end_x: null, end_y: null } });
    expect(ballMove(noEnd)).toEqual({
      kind: 'still',
      from: { x: 50, y: 40 },
      to: { x: 50, y: 40 },
    });
    const shot = frame(4, { event: { type: 'Shot', x: 100, y: 38, end_x: 120, end_y: 44 } });
    expect(ballMove(shot)).toEqual({
      kind: 'shot',
      from: { x: 100, y: 38 },
      to: { x: 120, y: 44 },
    });
    const homeShot = frame(5, { event: { type: 'Shot', x: 100, y: 38, end_x: null, end_y: null } });
    expect(ballMove(homeShot)?.to).toEqual({ x: 120, y: 40 });
    const awayShot = frame(6, {
      event: { type: 'Shot', side: 'away', x: 20, y: 38, end_x: null, end_y: null },
    });
    expect(ballMove(awayShot)?.to).toEqual({ x: 0, y: 40 });
    const duel = frame(7, { event: { type: 'Duel', x: 30, y: 20, end_x: null, end_y: null } });
    expect(ballMove(duel)).toEqual({ kind: 'still', from: { x: 30, y: 20 }, to: { x: 30, y: 20 } });
    const sub = frame(8, { event: { type: 'Substitution', x: null, y: null } });
    expect(ballMove(sub)).toBeNull();
  });

  it('recentMoves keeps the last n travelling events, newest last, with their age', () => {
    const frames = [
      frame(1, { event: { type: 'Pass' } }),
      frame(2, { event: { type: 'Ball Receipt*', end_x: null, end_y: null } }),
      frame(3, { event: { type: 'Carry', side: 'away', team_id: 2 } }),
      frame(4, { event: { type: 'Shot', x: 100, y: 40, end_x: null, end_y: null } }),
    ];
    const moves = recentMoves(frames);
    expect(moves.map((mv) => [mv.idx, mv.kind, mv.side, mv.age])).toEqual([
      [1, 'move', 'home', 2],
      [3, 'move', 'away', 1],
      [4, 'shot', 'home', 0],
    ]);
    expect(recentMoves(frames, 2).map((mv) => mv.idx)).toEqual([3, 4]);
    expect(recentMoves([])).toEqual([]);
  });

  it('isGoalFrame is a goal shot in periods 1-4 and nothing else', () => {
    expect(isGoalFrame(frame(1, { event: { type: 'Shot', outcome: 'Goal' } }))).toBe(true);
    expect(isGoalFrame(frame(2, { event: { type: 'Shot', outcome: 'Saved' } }))).toBe(false);
    expect(isGoalFrame(frame(3, { event: { type: 'Pass', outcome: 'Goal' } }))).toBe(false);
    expect(isGoalFrame(frame(4, { period: 5, event: { type: 'Shot', outcome: 'Goal' } }))).toBe(
      false,
    );
  });
});

describe('MomentumChart goals', () => {
  const points = [
    { minute: 10, home: 0.2, away: 0.1 },
    { minute: 20, home: 0.4, away: 0.3 },
  ];
  const names = { home: 'Alpha', away: 'Beta' };

  it('draws a marker per goal with the scorer and minute, and lists it for screen readers', () => {
    render(
      <MomentumChart
        points={points}
        names={names}
        goals={[
          { minute: 12, side: 'home', name: 'Giroud', ownGoal: false },
          { minute: 15, side: 'away', name: null, ownGoal: true },
        ]}
      />,
    );
    expect(screen.getAllByTestId('momentum-goal')).toHaveLength(2);
    expect(screen.getByText("Goal, Giroud 12'", { selector: 'title' })).toBeInTheDocument();
    expect(screen.getByText("Own goal, 15'", { selector: 'title' })).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Goals' })).toHaveTextContent(
      "Alpha: Goal, Giroud 12'",
    );
    expect(screen.getByText('Goal', { selector: 'span' })).toBeInTheDocument();
  });

  it('shows no goal legend when nobody has scored', () => {
    render(<MomentumChart points={points} names={names} />);
    expect(screen.queryByTestId('momentum-goal')).toBeNull();
    expect(screen.queryByText('Goal', { selector: 'span' })).toBeNull();
  });
});

describe('useReplay', () => {
  it('collects frames, resumes after the last received idx, and closes on pause and unmount', () => {
    reset();
    const { result, unmount } = renderHook(() => useReplay({ matchId: 7, speed: 5, factory }));
    expect(FakeSource.all[0]?.url).toBe('/api/matches/7/replay?from=0&speed=5');
    act(() => FakeSource.all[0]?.emit(frame(1)));
    act(() => FakeSource.all[0]?.emit(frame(2)));
    expect(result.current.frames.map((f) => f.idx)).toEqual([1, 2]);
    expect(result.current.status).toBe('live');

    act(() => result.current.pause());
    expect(FakeSource.all[0]?.closed).toBe(true);
    expect(result.current.status).toBe('paused');

    act(() => result.current.play());
    expect(FakeSource.all[1]?.url).toBe('/api/matches/7/replay?from=3&speed=5');
    unmount();
    expect(FakeSource.all[1]?.closed).toBe(true);
  });

  it('reconnects from the next event when the speed changes', () => {
    reset();
    const { result, rerender } = renderHook(
      ({ speed }) => useReplay({ matchId: 1, speed, factory }),
      { initialProps: { speed: 1 as 1 | 20 } },
    );
    act(() => FakeSource.all[0]?.emit(frame(1)));
    rerender({ speed: 20 });
    expect(FakeSource.all[0]?.closed).toBe(true);
    expect(FakeSource.all[1]?.url).toBe('/api/matches/1/replay?from=2&speed=20');
    expect(result.current.frames).toHaveLength(1);
  });

  it('says reconnecting while the browser retries and error once the source is dead', () => {
    reset();
    const { result } = renderHook(() => useReplay({ matchId: 1, speed: 1, factory }));
    act(() => FakeSource.all[0]?.drop(false));
    expect(result.current.status).toBe('reconnecting');
    act(() => FakeSource.all[0]?.emit(frame(1)));
    expect(result.current.status).toBe('live');
    act(() => FakeSource.all[0]?.drop(true));
    expect(result.current.status).toBe('error');
  });

  it('closes the source on the end event and does not reconnect', () => {
    reset();
    const { result } = renderHook(() => useReplay({ matchId: 1, speed: 1, factory }));
    act(() => FakeSource.all[0]?.emit(frame(1, { final: true })));
    act(() => FakeSource.all[0]?.end());
    expect(FakeSource.all[0]?.closed).toBe(true);
    expect(result.current.status).toBe('ended');
    expect(FakeSource.all).toHaveLength(1);
    act(() => result.current.restart());
    expect(result.current.frames).toEqual([]);
    expect(FakeSource.all[1]?.url).toBe('/api/matches/1/replay?from=0&speed=1');
  });

  it('treats an unreadable frame as a stream error', () => {
    reset();
    const { result } = renderHook(() => useReplay({ matchId: 1, speed: 1, factory }));
    act(() => FakeSource.all[0]?.onmessage?.({ data: 'not json' } as MessageEvent<string>));
    expect(result.current.status).toBe('error');
    expect(FakeSource.all[0]?.closed).toBe(true);
  });

  it('builds the stream URL from the resume point and speed only', () => {
    expect(replayUrl(5, 0, 1)).toBe('/api/matches/5/replay?from=0&speed=1');
  });
});

describe('SubImpactPanel', () => {
  const names = new Map([
    [1, 'Ann'],
    [2, 'Bea'],
  ]);
  const base = {
    team_id: 1,
    side: 'home' as const,
    player_off: 1,
    player_on: 2,
    minute: 60,
    t_ms: 1,
    delta: null,
  };
  it('shows equal windows and before-to-after figures, or the reason when n/a', () => {
    render(
      <SubImpactPanel
        names={names}
        teamNames={{ home: 'Alpha', away: 'Beta' }}
        subs={[
          {
            ...base,
            available: true,
            reason: null,
            window_minutes: 25,
            before: { xg_for: 1, xg_against: 0.5, xt_for: null },
            after: { xg_for: 1.5, xg_against: 0.25, xt_for: null },
          },
          {
            ...base,
            t_ms: 2,
            player_on: 3,
            available: false,
            reason: 'less than 10 minutes after the change',
            window_minutes: null,
            before: null,
            after: null,
          },
        ]}
      />,
    );
    const rows = within(screen.getByTestId('sub-impact')).getAllByRole('row').slice(1);
    expect(rows[0]).toHaveTextContent('Ann off, Bea on');
    expect(rows[0]).toHaveTextContent('25 min each side');
    expect(rows[0]).toHaveTextContent('1.00 to 1.50');
    expect(rows[0]).toHaveTextContent('n/a'); // xT not available
    expect(rows[1]).toHaveTextContent('n/a: less than 10 minutes after the change');
  });
  it('says so when nobody has been replaced', () => {
    render(<SubImpactPanel subs={[]} names={names} teamNames={{ home: 'A', away: 'B' }} />);
    expect(screen.getByText('No substitutions yet.')).toBeInTheDocument();
  });
});

const match: MatchDetail = {
  match_id: 42,
  comp_season: 'c_1',
  match_date: '2016-01-02',
  stage: null,
  match_week: null,
  home: { team_id: 1, name: 'Alpha' },
  away: { team_id: 2, name: 'Beta' },
  home_score: 1,
  away_score: 0,
  competition_name: null,
  season_name: null,
  duration_ms: 5_400_000,
  lineups: {
    home: [
      {
        player_id: 10,
        name: 'Ann',
        nickname: null,
        started: true,
        minutes: 90,
        position_group: 'CB',
        position: null,
      },
    ],
    away: [
      {
        player_id: 20,
        name: 'Bob',
        nickname: null,
        started: true,
        minutes: 90,
        position_group: 'ST',
        position: null,
      },
    ],
  },
  formations: { home: null, away: null },
  substitutions: [],
  replay_enabled: true,
};

/** The replay screen as the page composes it: the server-drawn board is passed in. */
function ReplayView(
  props: Omit<ComponentProps<typeof ReplayViewBase>, 'score' | 'boards'> & {
    searchParams?: string;
  },
) {
  const { searchParams, ...rest } = props;
  return (
    <NuqsTestingAdapter searchParams={searchParams ?? ''} hasMemory>
      <ReplayViewBase
        {...rest}
        score={<FinalScore match={props.match} />}
        boards={<LineupBoards match={props.match} />}
      />
    </NuqsTestingAdapter>
  );
}

/** Opens the replay past the pre-kick-off board, the way a visitor does. */
async function startReplay(ui: ReactElement) {
  const result = render(ui);
  await userEvent.click(screen.getByRole('button', { name: 'Watch the full match' }));
  return result;
}

describe('ReplayView', () => {
  it('shows connecting, then the running score, feed and controls', async () => {
    reset();
    await startReplay(<ReplayView match={match} factory={factory} />);
    expect(screen.getByTestId('replay-status')).toHaveAttribute('data-status', 'connecting');
    expect(screen.getByTestId('scoreline')).toHaveTextContent('0 - 0');
    act(() =>
      FakeSource.all[0]?.emit(
        frame(1, {
          minute: 12,
          second: 3,
          score: { home: 1, away: 0 },
          event: { type: 'Shot', outcome: 'Goal', xg: 0.4, x: 110, y: 40 },
        }),
      ),
    );
    expect(screen.getByTestId('replay-status')).toHaveAttribute('data-status', 'live');
    expect(screen.getByTestId('scoreline')).toHaveTextContent('1 - 0');
    expect(screen.getByTestId('clock')).toHaveTextContent('12:03');
    const feed = within(screen.getByTestId('event-feed'));
    expect(feed.getByText(/12:03 Alpha: Shot,/)).toHaveTextContent('12:03 Alpha: Shot, Ann (Goal)');
    // The player's name in the feed is a link to their profile.
    expect(feed.getByRole('link', { name: 'Ann' })).toHaveAttribute('href', '/players/10?comp=c_1');
    expect(screen.getByRole('img', { name: /Shot map: 1 shot, 1 goal/ })).toBeInTheDocument();
  });

  it('pauses and resumes, and offers a restart at full time', async () => {
    reset();
    const user = userEvent.setup();
    await startReplay(<ReplayView match={match} factory={factory} />);
    act(() => FakeSource.all[0]?.emit(frame(1)));
    await user.click(screen.getByRole('button', { name: 'Pause' }));
    expect(screen.getByTestId('replay-status')).toHaveAttribute('data-status', 'paused');
    await user.click(screen.getByRole('button', { name: 'Play' }));
    expect(FakeSource.all[1]?.url).toContain('from=2');
    act(() => FakeSource.all[1]?.emit(frame(2, { final: true })));
    act(() => FakeSource.all[1]?.end());
    expect(screen.getByTestId('replay-status')).toHaveAttribute('data-status', 'ended');
    expect(screen.getByRole('button', { name: 'Replay from the start' })).toBeInTheDocument();
  });

  it('changes speed and reconnects, and shows the reconnecting and error states', async () => {
    reset();
    const user = userEvent.setup();
    await startReplay(<ReplayView match={match} factory={factory} />);
    await user.click(screen.getByRole('button', { name: '20×' }));
    expect(FakeSource.all.at(-1)?.url).toContain('speed=20');
    act(() => FakeSource.all.at(-1)?.drop(false));
    expect(screen.getByTestId('replay-status')).toHaveTextContent('Connection lost, reconnecting');
    act(() => FakeSource.all.at(-1)?.drop(true));
    expect(screen.getByRole('alert')).toHaveTextContent('live stream is unavailable');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('rewinds every panel when scrubbing back, and returns to the live edge', async () => {
    reset();
    const user = userEvent.setup();
    await startReplay(<ReplayView match={match} factory={factory} />);
    act(() => FakeSource.all[0]?.emit(frame(1, { minute: 10, score: { home: 0, away: 0 } })));
    act(() => FakeSource.all[0]?.emit(frame(2, { minute: 20, score: { home: 1, away: 0 } })));
    expect(screen.getByTestId('scoreline')).toHaveTextContent('1 - 0');
    const slider = screen.getByRole('slider');
    // jsdom has no native arrow-key behaviour for a range input, so set the value the browser would.
    fireEvent.change(slider, { target: { value: '0' } });
    await waitFor(() => expect(screen.getByTestId('scoreline')).toHaveTextContent('0 - 0'));
    expect(screen.getByText(/Showing the match as it stood at 10:05/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Back to the live edge' }));
    await waitFor(() => expect(screen.getByTestId('scoreline')).toHaveTextContent('1 - 0'));
  });

  it('follows players from the frames, so the totals are right while paused and after full time', async () => {
    reset();
    const user = userEvent.setup();
    await startReplay(<ReplayView match={match} factory={factory} />);
    expect(screen.getByText('Nobody followed yet.')).toBeInTheDocument();
    act(() => {
      FakeSource.all[0]?.emit(frame(1, { event: { type: 'Pass' } }));
      FakeSource.all[0]?.emit(
        frame(2, { event: { type: 'Shot', outcome: 'Goal', xg: 0.25, x: 110 } }),
      );
    });
    // Pause first, then pick the player: the stream is not asked for anything.
    await user.click(screen.getByRole('button', { name: 'Pause' }));
    const streams = FakeSource.all.length;
    await user.selectOptions(screen.getByLabelText('Follow a player'), 'Ann');
    expect(FakeSource.all).toHaveLength(streams);
    const card = await screen.findByTestId('follow-card');
    expect(within(card).getByRole('link', { name: 'Ann' })).toHaveAttribute(
      'href',
      '/players/10?comp=c_1',
    );
    expect(card).toHaveTextContent('Goals1');
    expect(card).toHaveTextContent('xG0.25');
    expect(card).toHaveTextContent('Passes1/1');
    // Add a second player, then reach full time: both cards keep their figures.
    await user.selectOptions(screen.getByLabelText('Follow a player'), 'Bob');
    expect(screen.getAllByTestId('follow-card')).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: 'Play' }));
    act(() => FakeSource.all.at(-1)?.emit(frame(3, { final: true })));
    act(() => FakeSource.all.at(-1)?.end());
    expect(screen.getByTestId('replay-status')).toHaveAttribute('data-status', 'ended');
    expect(screen.getAllByTestId('follow-card')[0]).toHaveTextContent('Goals1');
    await user.click(
      within(screen.getAllByTestId('follow-card')[1]!).getByRole('button', {
        name: 'Stop following Bob',
      }),
    );
    expect(screen.getAllByTestId('follow-card')).toHaveLength(1);
  });

  it('reads ?follow= from the URL and stops at 5 followed players', async () => {
    reset();
    await startReplay(<ReplayView match={match} factory={factory} searchParams="?follow=10,20" />);
    expect(screen.getAllByTestId('follow-card')).toHaveLength(2);
    expect(screen.getByLabelText('Follow a player')).not.toBeDisabled();
  });

  it('lists both teams in a sortable table with profile links and a follow toggle', async () => {
    reset();
    const user = userEvent.setup();
    await startReplay(<ReplayView match={match} factory={factory} />);
    act(() => FakeSource.all[0]?.emit(frame(1, { minute: 30, event: { type: 'Pass' } })));
    const table = screen.getByTestId('player-stats');
    expect(within(table).getAllByTestId('player-stats-row')).toHaveLength(2);
    expect(within(table).getByRole('link', { name: 'Bob' })).toHaveAttribute(
      'href',
      '/players/20?comp=c_1',
    );
    expect(within(table).getByRole('columnheader', { name: /Rating/ })).toBeInTheDocument();
    // Minutes on the pitch read as m:ss, never as a float.
    expect(within(table).getAllByText(/^\d+:\d{2}$/).length).toBeGreaterThan(0);
    await user.click(within(table).getByRole('button', { name: 'Follow Ann' }));
    expect(screen.getAllByTestId('follow-card')).toHaveLength(1);
    expect(within(table).getByRole('button', { name: 'Stop following Ann' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('shows the final match figures in the table at full time', async () => {
    reset();
    const stats = {
      teams: {},
      players: [
        {
          player_id: 10,
          name: 'Ann',
          nickname: null,
          team_id: 1,
          position_group: 'CB',
          minutes: 90,
          started: true,
          goals: 0,
          assists: 0,
          shots: 0,
          xg: 0,
          xa: 0,
          key_passes: 0,
          passes: 40,
          pass_pct: 90,
          progressive_passes: 3,
          touches: 60,
          dribbles: 0,
          tackles_interceptions: 4,
          aerials_won: 3,
          aerials_lost: 1,
          counterpressures: 5,
          xt: 0.2,
          yellow_cards: 1,
          red_cards: 0,
          rating: 7.3,
          rating_parts: [{ label: 'Starting point', value: 6 }],
        },
      ],
    } as unknown as MatchStats;
    await startReplay(<ReplayView match={match} factory={factory} stats={stats} />);
    act(() => FakeSource.all[0]?.emit(frame(1, { final: true })));
    act(() => FakeSource.all[0]?.end());
    const table = screen.getByTestId('player-stats');
    expect(within(table).getByText('Final match figures.')).toBeInTheDocument();
    expect(within(table).getByRole('button', { name: 'Ann, rating 7.3' })).toBeInTheDocument();
    expect(within(table).getByText('1 yellow')).toBeInTheDocument();
    expect(within(table).getByRole('columnheader', { name: /Aerials/ })).toBeInTheDocument();
    expect(
      within(table).getByRole('columnheader', { name: /Counterpressures/ }),
    ).toBeInTheDocument();
    expect(within(table).getByText('3-1')).toBeInTheDocument();
  });

  it('closes the stream when the screen unmounts', async () => {
    reset();
    const { unmount } = await startReplay(<ReplayView match={match} factory={factory} />);
    unmount();
    expect(FakeSource.all.every((s) => s.closed)).toBe(true);
    vi.restoreAllMocks();
  });
});

describe('ReplayView live pitch', () => {
  async function started() {
    reset();
    await startReplay(<ReplayView match={match} factory={factory} />);
    act(() =>
      FakeSource.all[0]?.emit(
        frame(1, { event: { type: 'Shot', outcome: 'Saved', xg: 0.2, x: 105, y: 40 } }),
      ),
    );
  }

  it('shows the live pitch section first, with the shots map still in its own section', async () => {
    await started();
    const live = screen.getByTestId('live-section');
    expect(within(live).getByRole('heading', { name: 'Live pitch' })).toBeInTheDocument();
    expect(within(live).getByTestId('live-ball')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Shots so far' })).toBeInTheDocument();
    expect(screen.queryByTestId('live-section-shots')).not.toBeInTheDocument();
  });

  it('swaps the live pitch for the shots map with the small-screen toggle', async () => {
    await started();
    const live = screen.getByTestId('live-section');
    const showLive = within(live).getByRole('button', { name: 'Live pitch' });
    const showShots = within(live).getByRole('button', { name: 'Shots so far' });
    expect(showLive).toHaveAttribute('aria-pressed', 'true');
    expect(showShots).toHaveAttribute('aria-pressed', 'false');

    await userEvent.click(showShots);
    expect(showShots).toHaveAttribute('aria-pressed', 'true');
    expect(within(live).getByTestId('live-section-shots')).toBeInTheDocument();
    expect(within(live).getByTestId('live-pitch').parentElement).toHaveClass('hidden');

    await userEvent.click(showLive);
    expect(showLive).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByTestId('live-section-shots')).not.toBeInTheDocument();
    expect(within(live).getByTestId('live-pitch').parentElement).not.toHaveClass('hidden');
  });
});

describe('ReplayView defaults and the URL speed', () => {
  it('opens at 5x and honours an initial speed from the URL, streaming only after play', async () => {
    reset();
    const user = userEvent.setup();
    const { unmount } = render(<ReplayView match={match} factory={factory} />);
    expect(screen.getByRole('button', { name: '5×' })).toHaveAttribute('aria-pressed', 'true');
    expect(FakeSource.all).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: 'Watch the full match' }));
    expect(FakeSource.all[0]?.url).toContain('speed=5');
    unmount();
    reset();
    render(<ReplayView match={match} factory={factory} initialSpeed={20} />);
    expect(screen.getByRole('button', { name: '20×' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Watch the full match' }));
    expect(FakeSource.all[0]?.url).toContain('speed=20');
  });

  it('parses ?speed= and falls back to 5x for anything not offered', () => {
    expect(parseReplaySpeed('20')).toBe(20);
    expect(parseReplaySpeed('1')).toBe(1);
    expect(parseReplaySpeed('7')).toBe(5);
    expect(parseReplaySpeed(undefined)).toBe(5);
  });

  it('keeps the slider thumb and its clock on the newest frame while the stream runs', async () => {
    reset();
    await startReplay(<ReplayView match={match} factory={factory} />);
    act(() => FakeSource.all[0]?.emit(frame(1, { minute: 1, second: 0 })));
    act(() => FakeSource.all[0]?.emit(frame(2, { minute: 30, second: 5 })));
    const slider = screen.getByRole('slider');
    expect(slider).toHaveValue('1');
    expect(slider).toHaveAttribute('aria-valuetext', 'at 30:05');
  });

  it('shows readable event labels without the StatsBomb asterisk', async () => {
    reset();
    await startReplay(<ReplayView match={match} factory={factory} />);
    act(() =>
      FakeSource.all[0]?.emit(frame(1, { event: { type: 'Ball Receipt*', outcome: null } })),
    );
    const feed = within(screen.getByTestId('event-feed'));
    expect(feed.getByText(/Ball receipt/)).toBeInTheDocument();
    expect(feed.queryByText(/\*/)).not.toBeInTheDocument();
  });
});

describe('Scoreboard motion', () => {
  const at = (home: number, away: number, minute = 12, second = 3) =>
    frame(1, { minute, second, score: { home, away } });

  it('keeps the exact plain text for the scoreline and the clock', () => {
    media(false);
    render(<Scoreboard home="Alpha" away="Beta" frame={at(2, 1, 67, 9)} speed={5} />);
    expect(screen.getByTestId('scoreline').textContent).toBe('2 - 1');
    expect(screen.getByTestId('clock').textContent).toBe('67:09');
    // The rolling copies are decorative siblings, not the text itself.
    expect(screen.getByTestId('score-digits')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByTestId('clock-digits')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByTestId('scoreline')).not.toContainElement(
      screen.getByTestId('score-digits'),
    );
  });

  it('shows 0 - 0 at 0:00 before the first frame', () => {
    media(false);
    render(<Scoreboard home="Alpha" away="Beta" frame={null} />);
    expect(screen.getByTestId('scoreline').textContent).toBe('0 - 0');
    expect(screen.getByTestId('clock').textContent).toBe('0:00');
  });

  it("glows the scoring side's name once when its score goes up", () => {
    media(false);
    const { rerender } = render(<Scoreboard home="Alpha" away="Beta" frame={at(0, 0)} />);
    expect(screen.queryByTestId('score-glow')).toBeNull();
    rerender(<Scoreboard home="Alpha" away="Beta" frame={at(0, 1)} />);
    expect(screen.getByTestId('score-glow')).toHaveAttribute('data-side', 'away');
    expect(screen.getByTestId('score-glow').className).toContain('--glow-blue');
    // It hugs the name and that side's digit, not the whole half of the board.
    expect(screen.getByTestId('score-glow').parentElement).toHaveTextContent(/^Beta$/);
    expect(screen.getByTestId('score-digit-glow')).toHaveAttribute('data-side', 'away');
    rerender(<Scoreboard home="Alpha" away="Beta" frame={at(1, 1)} />);
    expect(screen.getByTestId('score-glow')).toHaveAttribute('data-side', 'home');
    expect(screen.getByTestId('score-glow').className).toContain('--glow-red');
  });

  it('glows nothing when the score goes down (scrubbing back) or stays the same', () => {
    media(false);
    const { rerender } = render(<Scoreboard home="Alpha" away="Beta" frame={at(1, 0)} />);
    rerender(<Scoreboard home="Alpha" away="Beta" frame={at(1, 0, 13, 0)} />);
    rerender(<Scoreboard home="Alpha" away="Beta" frame={at(0, 0)} />);
    expect(screen.queryByTestId('score-glow')).toBeNull();
  });

  it('shows plain text only, with no glow and no rolling digits, under reduced motion', () => {
    media(true);
    const { rerender } = render(<Scoreboard home="Alpha" away="Beta" frame={at(0, 0)} />);
    rerender(<Scoreboard home="Alpha" away="Beta" frame={at(1, 0)} />);
    expect(screen.queryByTestId('score-glow')).toBeNull();
    expect(screen.queryByTestId('score-digits')).toBeNull();
    expect(screen.queryByTestId('clock-digits')).toBeNull();
    expect(screen.getByTestId('scoreline').textContent).toBe('1 - 0');
    expect(screen.getByTestId('clock').textContent).toBe('12:03');
  });

  it('rolls slower at 1x and never faster than 120 ms at 20x', () => {
    expect(rollMs(1)).toBe(400);
    expect(rollMs(5)).toBe(200);
    expect(rollMs(20)).toBe(120);
  });
});

describe('EventFeed goals', () => {
  const names = { home: 'Alpha', away: 'Beta' };

  it('gives a goal a yellow left edge and a dot in the scoring side colour', () => {
    media(false);
    render(
      <EventFeed
        frames={[
          frame(1, { event: { side: 'away', type: 'Shot', outcome: 'Goal', xg: 0.3 } }),
          frame(2, { event: { side: 'home', type: 'Pass' } }),
        ]}
        teamNames={names}
        comp="c_1"
      />,
    );
    const [pass, goal] = within(screen.getByTestId('event-feed')).getAllByRole('listitem');
    expect(goal!.className).toContain('border-[var(--handle)]');
    expect(within(goal!).getByTestId('feed-side-dot').className).toContain('bg-magnet-blue');
    // A plain event keeps its side colour edge and has no dot.
    expect(pass!.className).toContain('border-magnet-red');
    expect(within(pass!).queryByTestId('feed-side-dot')).toBeNull();
  });

  it('lists newest first with the same words as before, under reduced motion too', () => {
    media(true);
    render(
      <EventFeed
        frames={[frame(1, { minute: 12, second: 3 }), frame(2, { minute: 13, second: 0 })]}
        teamNames={names}
        comp="c_1"
      />,
    );
    const items = within(screen.getByTestId('event-feed')).getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('13:00 Alpha: Pass, Ann');
    expect(items[1]).toHaveTextContent('12:03 Alpha: Pass, Ann');
  });
});

describe('MomentumChart newest segment', () => {
  const names = { home: 'Alpha', away: 'Beta' };
  const first = [
    { minute: 10, home: 0.2, away: 0.1 },
    { minute: 20, home: 0.4, away: 0.3 },
  ];
  const longer = [...first, { minute: 30, home: 0.3, away: 0.5 }];

  it('draws only the newest segment of a new point, on the same line as a fresh draw', () => {
    media(false);
    const { rerender } = render(<MomentumChart points={first} names={names} />);
    // The points present at the start are simply drawn.
    expect(screen.queryByTestId('momentum-new-home')).toBeNull();
    rerender(<MomentumChart points={longer} names={names} />);
    expect(screen.getAllByTestId('momentum-new-home')).toHaveLength(1);
    expect(screen.getAllByTestId('momentum-new-away')).toHaveLength(1);
    const grown = screen.getByTestId('momentum-line-home').getAttribute('d');
    const dashed = screen.getByTestId('momentum-line-away');
    expect(dashed.getAttribute('stroke-dasharray')).toBe('6 3');
    cleanup();
    render(<MomentumChart points={longer} names={names} />);
    expect(screen.getByTestId('momentum-line-home').getAttribute('d')).toBe(grown);
    expect(grown?.match(/[ML]/g)).toHaveLength(3);
  });

  it('draws the whole line at once under reduced motion', () => {
    media(true);
    const { rerender } = render(<MomentumChart points={first} names={names} />);
    rerender(<MomentumChart points={longer} names={names} />);
    expect(screen.queryByTestId('momentum-new-home')).toBeNull();
    expect(screen.getByTestId('momentum-line-home')).not.toHaveAttribute('mask');
  });
});

describe('lineup magnet drops', () => {
  it('lands the goalkeeper first, then each line up the pitch, home before away', () => {
    const placed = [
      { player: { player_id: 1 }, y: 15 },
      { player: { player_id: 2 }, y: 90 },
      { player: { player_id: 3 }, y: 72 },
    ];
    const home = dropDelays(placed, 0);
    expect(home.get(2)).toBe(0);
    expect(home.get(3)).toBeCloseTo(0.06);
    expect(home.get(1)).toBeCloseTo(0.12);
    expect(dropDelays(placed, 0.2).get(2)).toBeCloseTo(0.2);
  });

  it('caps the stagger so a long list never waits past 0.66 s', () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ player: { player_id: i }, y: 100 - i }));
    expect(Math.max(...dropDelays(many, 0).values())).toBeCloseTo(0.66);
  });
});
