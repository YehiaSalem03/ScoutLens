import { describe, expect, it } from 'vitest';
import {
  filterMoments,
  hiddenSteps,
  momentFacts,
  momentLabel,
  momentTitle,
  pickMoment,
  placeDiscs,
  plainText,
  stepParts,
  stepSide,
} from './moments-model';
import { action, CHANCE, KEEPER, LOSER, moment, RUNNER, step, STRIKER } from './test-moments';

const sentences = (m: ReturnType<typeof moment>) =>
  m.steps.map((_, i) => plainText(stepParts(m, i)));

describe('step sentences', () => {
  it('says who won the ball off whom, then each action in order', () => {
    expect(sentences(moment())).toEqual([
      'Ada Gloves intercepts a pass by Di Loser and passes to Bo Runner',
      'Bo Runner carries it 33 m and plays a through ball to Cy Striker',
      'Cy Striker scores',
    ]);
  });

  it('joins three actions with a comma, then "and"', () => {
    const m = moment({
      steps: [
        step(1, KEEPER, [
          action(1, { kind: 'carry', x: 20, end_x: 30 }),
          action(2, { kind: 'dribble' }),
          action(3),
        ]),
      ],
    });
    expect(sentences(m)[0]).toBe(
      'Ada Gloves intercepts a pass by Di Loser, carries it 9 m, beats a man and passes it on',
    );
  });

  it('opens a restart with the kick and says how a missed shot ended', () => {
    expect(sentences(CHANCE)).toEqual([
      'Bo Runner takes the corner, finding Cy Striker',
      'Cy Striker shoots, saved',
    ]);
  });

  it.each([
    ['corner', 'takes the corner'],
    ['free_kick', 'takes the free kick'],
    ['throw_in', 'takes the throw-in'],
    ['goal_kick', 'takes the goal kick'],
    ['kick_off', 'kicks off'],
  ] as const)('tells a %s and its pass as one action', (how, opening) => {
    const first = (completed: boolean, receiver = STRIKER) =>
      sentences(
        moment({
          start: { how, lost_by: null },
          steps: [step(1, RUNNER, [action(1, { completed })]), step(2, receiver)],
        }),
      )[0];
    expect(first(true)).toBe(`Bo Runner ${opening}, finding Cy Striker`);
    expect(first(true, RUNNER)).toBe(`Bo Runner ${opening}`);
    expect(first(false)).toBe(`Bo Runner ${opening}, but it does not reach a teammate`);
  });

  it('adds what the taker did after the restart pass', () => {
    const m = moment({
      start: { how: 'throw_in', lost_by: null },
      steps: [step(1, RUNNER, [action(1), action(2, { kind: 'carry' }), action(3)])],
    });
    expect(sentences(m)[0]).toBe('Bo Runner takes the throw-in, carries it 27 m and passes it on');
  });

  it('names no receiver for a pass that was not completed', () => {
    const m = moment({
      start: { how: 'other', lost_by: null },
      steps: [
        step(1, KEEPER, [action(1, { completed: false, cross: true })]),
        step(2, STRIKER, [action(30, { kind: 'shot' })]),
      ],
    });
    expect(sentences(m)[0]).toBe('Ada Gloves misplaces a cross');
  });

  it('names the loser by how he lost it, and nobody when the data does not show it', () => {
    const lost = moment({
      start: { how: 'recovery', lost_by: { player: LOSER, how: 'miscontrol' } },
    });
    expect(sentences(lost)[0]).toContain('recovers the ball after Di Loser miscontrols it');
    const unknown = moment({ start: { how: 'tackle', lost_by: null } });
    expect(sentences(unknown)[0]).toBe('Ada Gloves wins a tackle and passes to Bo Runner');
  });

  it('gives a penalty to the taker, with no pass to him from the fouled player', () => {
    const m = moment({
      origin: 'penalty',
      steps: [step(1, RUNNER, [action(1)]), step(2, STRIKER, [action(30, { kind: 'shot' })])],
      foul: { by: LOSER, on: RUNNER, minute: 23, second: 1 },
    });
    expect(sentences(m)).toEqual([
      'Bo Runner intercepts a pass by Di Loser, passes it on and is fouled by Di Loser',
      'Cy Striker takes the penalty and scores',
    ]);
    expect(plainText(momentTitle(m))).toBe('Penalty, foul by Di Loser on Bo Runner');
    const handball = { ...m, foul: { by: LOSER, on: null, minute: 23, second: 1 } };
    expect(plainText(momentTitle(handball))).toBe('Penalty given against Di Loser');
  });

  it('says who fouled the player before a penalty, in place of a mere touch', () => {
    const before = (actions: ReturnType<typeof action>[]) =>
      sentences(
        moment({
          origin: 'penalty',
          start: { how: 'other', lost_by: null },
          steps: [step(1, RUNNER, actions), step(2, STRIKER, [action(30, { kind: 'shot' })])],
          foul: { by: LOSER, on: RUNNER, minute: 23, second: 1 },
        }),
      )[0];
    expect(before([action(1, { kind: 'other' })])).toBe('Bo Runner is fouled by Di Loser');
    expect(before([action(1, { kind: 'win' })])).toBe(
      'Bo Runner wins it and is fouled by Di Loser',
    );
  });

  it('says whose own goal it was', () => {
    const m = moment({
      own_goal: true,
      steps: [step(1, LOSER, [action(30, { kind: 'own_goal', end_x: null, end_y: null })])],
    });
    expect(sentences(m)).toEqual(['Own goal by Di Loser']);
    expect(stepSide(m, m.steps[0]!)).toBe('away');
    expect(stepSide({ ...m, side: 'away' }, m.steps[0]!)).toBe('home');
  });
});

describe('header', () => {
  it('gives the figures of a move and leaves out zeros', () => {
    expect(momentFacts(moment())).toEqual(['14 seconds', '2 passes', '95 m gained']);
    expect(momentFacts(moment({ seconds: 1.2, passes: 1, metres_gained: -13 }))).toEqual([
      '1 second',
      '1 pass',
    ]);
    expect(momentFacts(moment({ seconds: 0, passes: 0, metres_gained: 0 }))).toEqual([]);
  });

  it('says how open play began and counts its passes once', () => {
    const m = moment({ origin: 'open_play', passes: 6, start: { how: 'throw_in', lost_by: null } });
    expect(plainText(momentTitle(m))).toBe('Open play, 6 passes after a throw-in');
    expect(momentFacts(m)).toEqual(['14 seconds', '95 m gained']);
    expect(plainText(momentTitle({ ...m, passes: 0 }))).toBe('Open play after a throw-in');
  });

  it('labels an open-play chance that did not score as a big chance', () => {
    expect(momentLabel(moment({ origin: 'open_play', goal: false }))).toBe('Big chance');
    expect(momentLabel(moment({ origin: 'open_play' }))).toBe('Open play');
  });
});

describe('choosing', () => {
  const moments = [{ ...CHANCE, id: 1 }, moment({ id: 2 })];

  it('falls back to the first goal for an unknown id', () => {
    expect(pickMoment(moments, 1)!.id).toBe(1);
    expect(pickMoment(moments, 999)!.id).toBe(2);
    expect(pickMoment(moments, null)!.id).toBe(2);
    expect(pickMoment([], null)).toBeNull();
  });

  it('filters by tag', () => {
    expect(filterMoments(moments, 'set_piece').map((m) => m.id)).toEqual([1]);
    expect(filterMoments(moments, 'all')).toHaveLength(2);
    expect(filterMoments(moments, 'high_win')).toEqual([]);
  });
});

describe('hiddenSteps', () => {
  it('folds only when at least two steps would be hidden', () => {
    expect([1, 8, 9, 10, 11].map(hiddenSteps)).toEqual([0, 0, 0, 2, 3]);
  });
});

describe('placeDiscs', () => {
  it('moves covering discs apart and keeps every one', () => {
    const same = { x: 60, y: 40 };
    const box = { width: 120, height: 80 };
    const out = placeDiscs([same, same, same, { x: 10, y: 10 }], 4.8, box, 3.4);
    expect(out).toHaveLength(4);
    expect(out[0]).toEqual(same);
    expect(out[3]).toEqual({ x: 10, y: 10 });
    for (let i = 0; i < out.length; i += 1)
      for (let j = i + 1; j < out.length; j += 1)
        expect(Math.hypot(out[i]!.x - out[j]!.x, out[i]!.y - out[j]!.y)).toBeGreaterThan(4.79);
  });

  it('keeps discs at the edges, moved or not, fully inside the pitch', () => {
    const flag = { x: 120, y: 80 };
    const out = placeDiscs(
      [flag, flag, flag, { x: 0, y: 0 }],
      4.8,
      { width: 120, height: 80 },
      3.4,
    );
    expect(out[0]).toEqual({ x: 116.6, y: 76.6 });
    expect(out[3]).toEqual({ x: 3.4, y: 3.4 });
    for (const p of out) {
      expect(p.x).toBeGreaterThanOrEqual(3.4);
      expect(p.x).toBeLessThanOrEqual(116.6);
      expect(p.y).toBeGreaterThanOrEqual(3.4);
      expect(p.y).toBeLessThanOrEqual(76.6);
    }
    expect(new Set(out.map((p) => `${p.x} ${p.y}`)).size).toBe(4);
  });
});
