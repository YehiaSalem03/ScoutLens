import { describe, expect, it } from 'vitest';
import { buildFrames, type TimelineEvent, type TimelineSub } from './timeline';

const HOME = 1;
const AWAY = 2;
const MIN = 60_000;

let counter = 0;
function ev(
  over: Partial<TimelineEvent> & Pick<TimelineEvent, 't_ms' | 'team_id' | 'type'>,
): TimelineEvent {
  return {
    idx: counter++,
    period: 1,
    minute: Math.floor(over.t_ms / MIN),
    second: 0,
    player_id: null,
    recipient_id: null,
    player_name: null,
    outcome: null,
    x: null,
    y: null,
    end_x: null,
    end_y: null,
    xt_added: null,
    xg: null,
    ...over,
  };
}
const reset = () => {
  counter = 0;
};

describe('buildFrames: running state', () => {
  it('tracks the score (shot goals and own goals) and cumulative xG per side', () => {
    reset();
    const events = [
      ev({ t_ms: 0, team_id: HOME, type: 'Pass' }),
      ev({ t_ms: 1 * MIN, team_id: HOME, type: 'Shot', outcome: 'Saved', xg: 0.1 }),
      ev({ t_ms: 2 * MIN, team_id: AWAY, type: 'Shot', outcome: 'Goal', xg: 0.3 }),
      ev({ t_ms: 3 * MIN, team_id: HOME, type: 'Own Goal For' }),
      ev({ t_ms: 4 * MIN, team_id: HOME, type: 'Shot', outcome: 'Goal', xg: 0.25 }),
    ];
    const frames = buildFrames({ homeTeamId: HOME, awayTeamId: AWAY, events, subs: [] });

    expect(frames.map((f) => [f.score.home, f.score.away])).toEqual([
      [0, 0],
      [0, 0],
      [0, 1],
      [1, 1],
      [2, 1],
    ]);
    expect(frames.map((f) => f.xg)).toEqual([
      { home: 0, away: 0 },
      { home: 0.1, away: 0 },
      { home: 0.1, away: 0.3 },
      { home: 0.1, away: 0.3 },
      { home: 0.35, away: 0.3 },
    ]);
    expect(frames.map((f) => f.final)).toEqual([false, false, false, false, true]);
  });

  it('emits shoot-out events but never counts them', () => {
    reset();
    const events = [
      ev({ t_ms: 0, team_id: HOME, type: 'Shot', outcome: 'Goal', xg: 0.5, period: 4 }),
      ev({ t_ms: 10 * MIN, team_id: AWAY, type: 'Shot', outcome: 'Goal', xg: 0.76, period: 5 }),
    ];
    const frames = buildFrames({ homeTeamId: HOME, awayTeamId: AWAY, events, subs: [] });
    expect(frames).toHaveLength(2);
    expect(frames[1]?.score).toEqual({ home: 1, away: 0 });
    expect(frames[1]?.xg).toEqual({ home: 0.5, away: 0 });
  });

  it('reports xG as null (not 0) when any counted shot has no model value', () => {
    reset();
    const events = [
      ev({ t_ms: 0, team_id: HOME, type: 'Shot', outcome: 'Saved', xg: 0.2 }),
      ev({ t_ms: MIN, team_id: AWAY, type: 'Shot', outcome: 'Saved', xg: null }),
    ];
    const frames = buildFrames({ homeTeamId: HOME, awayTeamId: AWAY, events, subs: [] });
    expect(frames.map((f) => f.xg)).toEqual([null, null]);
  });

  it('sums xT over the rolling 5-minute window per side, and is null without an xT grid', () => {
    reset();
    const events = [
      ev({ t_ms: 0, team_id: HOME, type: 'Pass', xt_added: 0.02 }),
      ev({ t_ms: 3 * MIN, team_id: AWAY, type: 'Pass', xt_added: 0.05 }),
      ev({ t_ms: 6 * MIN, team_id: HOME, type: 'Carry', xt_added: -0.01 }),
      ev({ t_ms: 6 * MIN, team_id: HOME, type: 'Ball Receipt*' }),
    ];
    const frames = buildFrames({ homeTeamId: HOME, awayTeamId: AWAY, events, subs: [] });
    // Window (t - 5 min, t]: at 6 min the 0 min pass has dropped out, the 3 min one has not.
    expect(frames.map((f) => f.momentum)).toEqual([
      { home: 0.02, away: 0 },
      { home: 0.02, away: 0.05 },
      { home: -0.01, away: 0.05 },
      { home: -0.01, away: 0.05 },
    ]);

    reset();
    const noXt = buildFrames({
      homeTeamId: HOME,
      awayTeamId: AWAY,
      events: [ev({ t_ms: 0, team_id: HOME, type: 'Pass' })],
      subs: [],
    });
    expect(noXt[0]?.momentum).toBeNull();
  });

  it('carries the key-pass player on a shot so a client can credit xA, and null elsewhere', () => {
    reset();
    const frames = buildFrames({
      homeTeamId: HOME,
      awayTeamId: AWAY,
      events: [
        ev({ t_ms: 0, team_id: HOME, type: 'Pass', player_id: 7, recipient_id: 8 }),
        ev({
          t_ms: MIN,
          team_id: HOME,
          type: 'Shot',
          outcome: 'Goal',
          player_id: 8,
          xg: 0.4,
          key_pass_player_id: 7,
        }),
      ],
      subs: [],
    });
    expect(frames.map((f) => f.event.key_pass_player_id)).toEqual([null, 7]);
    expect(frames[0]).not.toHaveProperty('focus');
  });

  it('passes the aerial and counterpress flags through, false when an event has none', () => {
    reset();
    const frames = buildFrames({
      homeTeamId: HOME,
      awayTeamId: AWAY,
      events: [
        ev({ t_ms: 0, team_id: HOME, type: 'Clearance', aerial_won: true }),
        ev({ t_ms: MIN, team_id: AWAY, type: 'Duel', aerial_lost: true }),
        ev({ t_ms: 2 * MIN, team_id: AWAY, type: 'Pressure', counterpress: true }),
        ev({ t_ms: 3 * MIN, team_id: HOME, type: 'Pass' }),
      ],
      subs: [],
    });
    expect(
      frames.map((f) => [f.event.aerial_won, f.event.aerial_lost, f.event.counterpress]),
    ).toEqual([
      [true, false, false],
      [false, true, false],
      [false, false, true],
      [false, false, false],
    ]);
  });
});

describe('buildFrames: substitution impact (equal windows, no future)', () => {
  /** Home sub at 30'. Home xG 0.2 at 25' (before), 0.1 at 35' and 0.3 at 50' (after); away 0.3 at 40'. */
  function match(): { events: TimelineEvent[]; subs: TimelineSub[] } {
    reset();
    const events = [
      ev({ t_ms: 0, team_id: HOME, type: 'Pass' }),
      ev({ t_ms: 25 * MIN, team_id: HOME, type: 'Shot', outcome: 'Saved', xg: 0.2 }),
      ev({ t_ms: 35 * MIN, team_id: HOME, type: 'Shot', outcome: 'Saved', xg: 0.1 }),
      ev({ t_ms: 40 * MIN, team_id: AWAY, type: 'Shot', outcome: 'Saved', xg: 0.3 }),
      ev({ t_ms: 45 * MIN, team_id: HOME, type: 'Pass' }),
      ev({ t_ms: 45 * MIN + 10_000, team_id: HOME, type: 'Pass' }),
      ev({ t_ms: 50 * MIN, team_id: HOME, type: 'Shot', outcome: 'Saved', xg: 0.3 }),
      ev({ t_ms: 60 * MIN, team_id: HOME, type: 'Pass' }),
    ];
    const subs: TimelineSub[] = [
      { team_id: HOME, t_ms: 30 * MIN, minute: 30, player_off: 10, player_on: 11 },
    ];
    return { events, subs };
  }

  it('is n/a until each side has 10 minutes, so no frame shows play it has not reached', () => {
    const { events, subs } = match();
    const frames = buildFrames({ homeTeamId: HOME, awayTeamId: AWAY, events, subs });
    // idx 1 (25') precedes the substitution; idx 2 (35') has only 5 minutes after it.
    expect(frames[1]?.sub_impact).toBeNull();
    const at35 = frames[2]?.sub_impact?.[0];
    expect(at35?.available).toBe(false);
    expect(at35?.reason).toMatch(/at least 10 minutes/);
    expect(at35?.before).toBeNull();
  });

  it('uses the shorter of the two sides for both windows and scales to per 90', () => {
    const { events, subs } = match();
    const frames = buildFrames({ homeTeamId: HOME, awayTeamId: AWAY, events, subs });

    // At 45': 15 minutes after, 30 before, so both windows are 15 minutes: (15, 30] and (30, 45].
    const at45 = frames[4]?.sub_impact?.[0];
    expect(at45?.window_minutes).toBe(15);
    expect(at45?.before?.xg_for).toBeCloseTo(0.2 * 6, 3); // 25' shot in (15,30]
    expect(at45?.after?.xg_for).toBeCloseTo(0.1 * 6, 3); // 35' shot in (30,45]
    expect(at45?.after?.xg_against).toBeCloseTo(0.3 * 6, 3); // away 40' shot
    expect(at45?.delta?.xg_for).toBeCloseTo(-0.6, 3);

    // At 60': 30 minutes each side: (0, 30] and (30, 60].
    const final = frames[7]?.sub_impact?.[0];
    expect(final?.window_minutes).toBe(30);
    expect(final?.before?.xg_for).toBeCloseTo(0.2 * 3, 3);
    expect(final?.after?.xg_for).toBeCloseTo(0.4 * 3, 3);
    expect(final?.delta).toMatchObject({ xg_for: 0.6, xg_against: 0.9 });
    expect(final?.delta?.xt_for).toBeNull(); // no xT in this match
  });

  it('refreshes on a new minute but not on every event, and the last frame always carries it', () => {
    const { events, subs } = match();
    const frames = buildFrames({ homeTeamId: HOME, awayTeamId: AWAY, events, subs });
    // idx 5 is 10 s after idx 4: same minute bucket, nothing changed.
    expect(frames[4]?.sub_impact).not.toBeNull();
    expect(frames[5]?.sub_impact).toBeNull();
    expect(frames[7]?.sub_impact).not.toBeNull();
  });

  it('puts the full state on the first frame of a resumed stream', () => {
    const { events, subs } = match();
    const full = buildFrames({ homeTeamId: HOME, awayTeamId: AWAY, events, subs });
    const resumed = buildFrames({ homeTeamId: HOME, awayTeamId: AWAY, events, subs, from: 5 });

    expect(resumed.map((f) => f.idx)).toEqual([5, 6, 7]);
    // Same running state as the uninterrupted stream, but a null sub_impact would be lost on resume.
    expect(resumed[0]?.sub_impact).not.toBeNull();
    expect(resumed[0]?.score).toEqual(full[5]?.score);
    expect(resumed[2]?.sub_impact).toEqual(full[7]?.sub_impact);
  });

  it('computes xT per 90 in the same windows when the grid was applied', () => {
    const { events, subs } = match();
    events[1] = { ...events[1]!, xt_added: 0.06 }; // 25': before
    events[4] = { ...events[4]!, xt_added: 0.12 }; // 45': after (15-minute window ends here)
    const frames = buildFrames({ homeTeamId: HOME, awayTeamId: AWAY, events, subs });
    const at45 = frames[4]?.sub_impact?.[0];
    expect(at45?.before?.xt_for).toBeCloseTo(0.06 * 6, 3);
    expect(at45?.after?.xt_for).toBeCloseTo(0.12 * 6, 3);
  });
});
