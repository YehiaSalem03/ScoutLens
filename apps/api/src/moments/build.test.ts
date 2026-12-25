import { describe, expect, it } from 'vitest';
import { buildMoments, type PositionRow } from './build';
import type { MomentEvent } from './classify';
import { matchMomentsSchema } from './moments.schemas';

const HOME = 1;
const AWAY = 2;

type Over = Partial<MomentEvent>;

/** Events in idx order, one second apart unless a `t_ms` says otherwise. */
function match(...rows: Over[]): MomentEvent[] {
  return rows.map((over, i) => {
    const idx = over.idx ?? i + 1;
    const t_ms = over.t_ms ?? idx * 1000;
    return {
      idx,
      period: 1,
      minute: Math.floor(t_ms / 60_000),
      second: Math.floor(t_ms / 1000) % 60,
      t_ms,
      team_id: HOME,
      player_id: 10,
      player_name: `Player ${over.player_id ?? 10}`,
      possession: 1,
      play_pattern: 'Regular Play',
      type: 'Pass',
      outcome: over.type && over.type !== 'Pass' ? null : 'Complete',
      x: 70,
      y: 40,
      end_x: null,
      end_y: null,
      pass_type: null,
      pass_cross: null,
      pass_technique: null,
      duel_type: null,
      gk_type: null,
      xt_added: null,
      shot_type: null,
      is_penalty: null,
      is_goal: null,
      xg: null,
      origin: null,
      ...over,
    };
  });
}

const shot = (over: Over = {}): Over => ({
  type: 'Shot',
  player_id: 11,
  x: 108,
  outcome: over.is_goal ? 'Goal' : 'Saved',
  shot_type: 'Open Play',
  is_penalty: false,
  is_goal: false,
  xg: 0.1,
  origin: 'open_play',
  ...over,
});
const goal = (over: Over = {}): Over => shot({ is_goal: true, ...over });

const build = (events: MomentEvent[], positions: PositionRow[] = []) =>
  buildMoments({ homeTeamId: HOME, events, positions });

function only(events: MomentEvent[], positions: PositionRow[] = []) {
  const moments = build(events, positions);
  expect(moments).toHaveLength(1);
  return moments[0]!;
}

/** A move the clock cannot call a counter or a high win: it starts deep and takes 40 s. */
const slow = (...rows: Over[]): MomentEvent[] =>
  match({ type: 'Ball Recovery', x: 30, t_ms: 0 }, ...rows);

describe('which attacks are listed', () => {
  it('lists a big chance and drops a small one', () => {
    expect(build(slow(shot({ t_ms: 40_000, xg: 0.29 })))).toEqual([]);
    const m = only(slow(shot({ t_ms: 40_000, xg: 0.3 })));
    expect(m).toMatchObject({ goal: false, origin: 'open_play', tags: ['big_chance'] });
  });

  it('keeps one moment for a rebound goal, ending at the goal', () => {
    const m = only(
      slow(
        shot({ t_ms: 40_000, xg: 0.7 }),
        { type: 'Ball Recovery', t_ms: 41_000, player_id: 12 },
        goal({ t_ms: 42_000, xg: 0.2, player_id: 12 }),
      ),
    );
    expect(m).toMatchObject({ id: 4, goal: true, xg: 0.2, score_after: { home: 1, away: 0 } });
    expect(m.steps.flatMap((s) => s.actions.map((a) => a.idx))).toEqual([1, 2, 3, 4]);
  });

  it('keeps the best shot of an attack without a goal, the earliest on a tie', () => {
    const m = only(slow(shot({ xg: 0.4 }), shot({ xg: 0.5 }), shot({ xg: 0.5 })));
    expect(m.id).toBe(3);
  });

  it('ignores a shoot-out kick', () => {
    const events = match(goal({ period: 5, is_penalty: true, origin: 'penalty', xg: 0.76 }));
    expect(build(events)).toEqual([]);
  });

  it('counts the score up to each moment', () => {
    const [first, second] = build(
      match(goal({ team_id: AWAY }), goal({ possession: 2, t_ms: 90_000 })),
    );
    expect(first).toMatchObject({ side: 'away', score_after: { home: 0, away: 1 } });
    expect(second).toMatchObject({ side: 'home', score_after: { home: 1, away: 1 } });
  });
});

describe('how a move is labelled', () => {
  it.each(['penalty', 'direct_free_kick', 'corner', 'free_kick', 'long_throw'])(
    'takes %s from shot_origin over the clock',
    (origin) => {
      const m = only(match({ type: 'Ball Recovery', x: 30 }, goal({ origin })));
      expect(m.origin).toBe(origin);
      expect(m.tags).toContain('set_piece');
    },
  );

  it('calls a move a counter on the clock: from the own half, shot within 15 s', () => {
    const at = (x: number, t_ms: number) =>
      only(match({ type: 'Ball Recovery', x, t_ms: 0 }, goal({ t_ms }))).origin;
    expect(at(59, 15_000)).toBe('counter');
    expect(at(59, 15_100)).toBe('open_play');
    expect(at(60, 15_000)).toBe('open_play');
  });

  it('calls a move a counter when the data does, however long it took', () => {
    const m = only(slow(shot({ t_ms: 40_000, play_pattern: 'From Counter' })));
    expect(m).toMatchObject({ origin: 'counter', goal: false, tags: ['counter'] });
  });

  it('calls a quick move from 40 m out a high win', () => {
    const m = only(match({ type: 'Interception', x: 77 }, shot()));
    expect(m).toMatchObject({ origin: 'high_win', tags: ['high_win'] });
    expect(build(match({ type: 'Interception', x: 76 }, shot()))).toEqual([]);
  });

  it('never calls a move from a restart a counter', () => {
    const m = only(
      match(
        { pass_type: 'Throw-in', x: 30 },
        goal({ play_pattern: 'From Counter', player_id: 11 }),
      ),
    );
    expect(m.origin).toBe('open_play');
    expect(m.start.how).toBe('throw_in');
  });

  it('calls ten completed passes a build-up', () => {
    const passes = (n: number) =>
      slow(...Array.from({ length: n }, () => ({})), goal({ t_ms: 40_000 }));
    expect(only(passes(10))).toMatchObject({ origin: 'build_up', passes: 10 });
    expect(only(passes(9))).toMatchObject({ origin: 'open_play', passes: 9 });
  });
});

describe('where a move starts', () => {
  it('starts at the last restart inside the attack', () => {
    const m = only(
      match(
        { type: 'Ball Recovery', x: 30 },
        {},
        { pass_type: 'Free Kick', x: 50, player_id: 12 },
        goal(),
      ),
    );
    expect(m.start).toEqual({ how: 'free_kick', lost_by: null });
    expect(m.steps.map((s) => s.actions[0]!.idx)).toEqual([3, 4]);
  });

  it('starts at the first touch, skipping events that are not touches', () => {
    const m = only(
      match(
        { type: 'Duel', duel_type: 'Aerial Lost' },
        { type: 'Goal Keeper', gk_type: 'Shot Faced' },
        { type: 'Pressure' },
        { type: 'Duel', duel_type: 'Tackle', x: 40 },
        goal(),
      ),
    );
    expect(m.start.how).toBe('tackle');
    expect(m.steps[0]!.actions[0]).toMatchObject({ idx: 4, kind: 'win' });
  });

  it("names who lost the ball from the opponent's last touch", () => {
    const lost = (over: Over) =>
      only(match({ team_id: AWAY, player_id: 20, ...over }, { type: 'Interception' }, goal())).start
        .lost_by;
    const player = { player_id: 20, name: 'Player 20' };
    expect(lost({ outcome: 'Incomplete' })).toEqual({ player, how: 'pass' });
    expect(lost({ outcome: 'Out', pass_type: 'Corner' })).toEqual({ player, how: 'corner' });
    expect(lost({ type: 'Miscontrol' })).toEqual({ player, how: 'miscontrol' });
    expect(lost({ type: 'Dispossessed' })).toEqual({ player, how: 'dispossessed' });
    expect(lost({ type: 'Dribble', outcome: 'Incomplete' })).toEqual({ player, how: 'dribble' });
    expect(lost({ type: 'Shot', outcome: 'Blocked', xg: 0.01 })).toEqual({ player, how: 'shot' });
  });

  it('names nobody when the data does not show the loss', () => {
    const carried = match({ team_id: AWAY, type: 'Carry' }, { type: 'Interception' }, goal());
    expect(only(carried).start.lost_by).toBeNull();
    const longAgo = match(
      { idx: 1, team_id: AWAY, type: 'Miscontrol' },
      { idx: 12, type: 'Interception' },
      goal({ idx: 13 }),
    );
    expect(only(longAgo).start.lost_by).toBeNull();
  });
});

describe('steps', () => {
  it("merges one player's touches and marks the pass that added the most threat", () => {
    const m = only(
      match(
        { type: 'Ball Recovery', x: 20 },
        { type: 'Carry', x: 20, end_x: 40 },
        { xt_added: 0.02, pass_cross: true },
        { player_id: 12, xt_added: 0.2, pass_technique: 'Through Ball' },
        goal({ x: 110 }),
      ),
    );
    expect(m.steps.map((s) => [s.n, s.player?.player_id, s.actions.map((a) => a.kind)])).toEqual([
      [1, 10, ['win', 'carry', 'pass']],
      [2, 12, ['pass']],
      [3, 11, ['shot']],
    ]);
    expect(m.best_pass_step).toBe(2);
    expect(m.steps[0]!.actions[2]).toMatchObject({ cross: true, through_ball: false });
    expect(m.steps[1]!.actions[0]).toMatchObject({ through_ball: true, xt: 0.2 });
    expect(m).toMatchObject({ seconds: 4, passes: 2, metres_gained: 82 });
  });

  it('gives an own goal its own last step, credited to the opponent', () => {
    const m = only(
      match(
        { pass_type: 'Corner', x: 120, y: 0 },
        { team_id: AWAY, type: 'Own Goal Against', player_id: 20 },
        { type: 'Own Goal For', player_id: null, player_name: null, x: 115 },
      ),
    );
    const scorer = { player_id: 20, name: 'Player 20' };
    expect(m).toMatchObject({
      own_goal: true,
      goal: true,
      xg: null,
      outcome: null,
      player: scorer,
      origin: 'corner',
      positions: null,
      score_after: { home: 1, away: 0 },
    });
    expect(m.steps.at(-1)).toMatchObject({ player: scorer, actions: [{ kind: 'own_goal' }] });
  });

  it('labels an own goal from an opponent-half free kick only within the window', () => {
    const origin = (x: number, t_ms: number) =>
      only(
        match(
          { pass_type: 'Free Kick', x, t_ms: 0 },
          { type: 'Own Goal For', player_id: null, t_ms },
        ),
      ).origin;
    expect(origin(70, 20_000)).toBe('free_kick');
    expect(origin(70, 20_100)).toBe('open_play');
    expect(origin(50, 5_000)).toBe('open_play');
  });
});

describe('penalties', () => {
  const kick = (over: Over = {}): Over => ({
    ...shot({ is_penalty: true, shot_type: 'Penalty', origin: 'penalty', xg: 0.76, ...over }),
    possession: 3,
  });

  it('tells the attack before the foul, then the kick', () => {
    const m = only(
      match(
        { type: 'Ball Recovery', x: 40, possession: 2, t_ms: 0 },
        { possession: 2, t_ms: 2000 },
        {
          team_id: AWAY,
          type: 'Foul Committed',
          player_id: 20,
          possession: 2,
          t_ms: 6000,
        },
        { type: 'Foul Won', player_id: 11, x: 105, possession: 2, t_ms: 6000 },
        kick({ is_goal: true, t_ms: 90_000 }),
      ),
    );
    expect(m).toMatchObject({
      origin: 'penalty',
      tags: ['goal', 'big_chance', 'set_piece'],
      seconds: 6,
      passes: 1,
      metres_gained: 59,
      start: { how: 'recovery', lost_by: null },
      foul: {
        by: { player_id: 20, name: 'Player 20' },
        on: { player_id: 11, name: 'Player 11' },
        minute: 0,
        second: 6,
      },
    });
    expect(m.steps.map((s) => s.actions.map((a) => a.kind))).toEqual([
      ['win', 'pass'],
      ['other'],
      ['shot'],
    ]);
  });

  it('keeps a missed penalty, with no one fouled for a handball', () => {
    const m = only(
      match(
        { team_id: AWAY, type: 'Foul Committed', player_id: 20, possession: 2 },
        kick({ outcome: 'Off T' }),
      ),
    );
    expect(m).toMatchObject({
      goal: false,
      tags: ['big_chance', 'set_piece'],
      start: { how: 'penalty', lost_by: null },
      foul: { by: { player_id: 20 }, on: null },
      seconds: 0,
      passes: 0,
      metres_gained: 0,
    });
    expect(m.steps).toHaveLength(1);
  });

  it('tells the kick alone when the data has no foul', () => {
    const m = only(match(kick({ is_goal: true })));
    expect(m).toMatchObject({ foul: null, start: { how: 'penalty' } });
    expect(m.steps).toHaveLength(1);
  });

  it('does not call a rebound from a penalty a high win', () => {
    const m = only(
      match(kick({ xg: 0.76 }), goal({ possession: 3, xg: 0.2, x: 114, player_id: 12 })),
    );
    expect(m).toMatchObject({ origin: 'open_play', start: { how: 'penalty' } });
  });
});

describe('positions', () => {
  const frame: PositionRow = {
    idx: 2,
    player_id: 30,
    player_name: 'Keeper',
    x: 119,
    y: 40,
    is_teammate: false,
    is_keeper: true,
  };

  it('gives the players at the shot, and null when the shot has no frame', () => {
    const events = slow(goal({ t_ms: 40_000 }));
    expect(only(events, [frame]).positions).toEqual([
      { x: 119, y: 40, teammate: false, keeper: true, player: { player_id: 30, name: 'Keeper' } },
    ]);
    expect(only(events, [{ ...frame, idx: 9 }]).positions).toBeNull();
  });

  it('returns what the response schema promises', () => {
    const moments = build(slow(goal({ t_ms: 40_000 })), [frame]);
    expect(() => matchMomentsSchema.parse({ match_id: 1, moments })).not.toThrow();
  });
});
