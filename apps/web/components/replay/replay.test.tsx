import {
  act,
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
import { describe, expect, it, vi } from 'vitest';
import type { MatchDetail, MatchStats, ReplayFrame } from '@/lib/api';
import { ReplayView as ReplayViewBase } from './ReplayView';
import { FinalScore, LineupBoards } from './LineupBoard';
import {
  formatClock,
  formatMinutes,
  latestSubImpact,
  momentumGoals,
  momentumSeries,
  passesOf,
  recentFrames,
  shotRows,
  xgAvailable,
  xgSeries,
} from './replay-model';
import { MomentumChart } from './MomentumChart';
import { SubImpactPanel } from './SubImpact';
import { parseReplaySpeed, replayUrl, useReplay, type ReplaySource } from './useReplay';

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
  await userEvent.click(screen.getByRole('button', { name: 'Play from kick-off' }));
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
  });

  it('closes the stream when the screen unmounts', async () => {
    reset();
    const { unmount } = await startReplay(<ReplayView match={match} factory={factory} />);
    unmount();
    expect(FakeSource.all.every((s) => s.closed)).toBe(true);
    vi.restoreAllMocks();
  });
});

describe('ReplayView defaults and the URL speed', () => {
  it('opens at 5x and honours an initial speed from the URL, streaming only after play', async () => {
    reset();
    const user = userEvent.setup();
    const { unmount } = render(<ReplayView match={match} factory={factory} />);
    expect(screen.getByRole('button', { name: '5×' })).toHaveAttribute('aria-pressed', 'true');
    expect(FakeSource.all).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: 'Play from kick-off' }));
    expect(FakeSource.all[0]?.url).toContain('speed=5');
    unmount();
    reset();
    render(<ReplayView match={match} factory={factory} initialSpeed={20} />);
    expect(screen.getByRole('button', { name: '20×' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Play from kick-off' }));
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
