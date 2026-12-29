import { describe, expect, it } from 'vitest';
import { beside, freeSpot, initials, playPlan, tagName, untilShot } from './moments-playback';
import { action, moment, person, step } from './test-moments';

describe('who is who', () => {
  it('gives initials and a surname with its particles', () => {
    expect(initials(person(1, 'Virgil van Dijk'))).toBe('VvD');
    expect(tagName(person(1, 'Virgil van Dijk'))).toBe('van Dijk');
    expect(initials(person(1, "N''Golo Kanté"))).toBe('NK');
    expect(tagName(person(1, 'Jamie Vardy'))).toBe('Vardy');
    expect(initials(person(1, 'Ana Bo Cy Dee'))).toBe('AD');
    expect(initials(null)).toBe('?');
  });
});

describe('how a move plays', () => {
  it('moves the ball for every pass, carry and shot, ending in the net', () => {
    const plan = playPlan(moment());
    expect(plan.map((s) => s.legs.map((l) => l.kind))).toEqual([
      ['pass'],
      ['carry', 'pass'],
      ['shot'],
    ]);
    expect(plan[2]!.legs[0]!.to.x).toBeGreaterThan(120);
    expect(untilShot(plan, 1)).toBe(plan[0]!.ms + plan[1]!.ms + plan[2]!.legs[0]!.at);
  });

  it('takes an own goal into the goal too', () => {
    const own = moment({
      own_goal: true,
      steps: [step(1, person(2, 'A B'), [action(30, { kind: 'own_goal', end_x: null })])],
    });
    expect(playPlan(own)[0]!.legs[0]).toMatchObject({ kind: 'shot' });
    expect(playPlan(own)[0]!.legs[0]!.to.x).toBeGreaterThan(120);
  });

  it('keeps a move of twenty steps watchable', () => {
    const steps = Array.from({ length: 24 }, (_, i) => step(i + 1));
    const total = playPlan(moment({ steps })).reduce((sum, s) => sum + s.ms, 0);
    expect(total).toBeCloseTo(14_000);
  });
});

describe('where a tag goes', () => {
  it('never lands on what is taken, or off the pitch', () => {
    const bounds = { width: 120, height: 80 };
    const size = { width: 12, height: 4 };
    const at = { x: 2, y: 2 };
    const first = freeSpot(size, beside(at, 2.7, size), [], bounds);
    const second = freeSpot(size, beside(at, 2.7, size), [first], bounds);
    for (const box of [first, second]) {
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
    }
    const apart =
      second.x >= first.x + first.width ||
      first.x >= second.x + second.width ||
      second.y >= first.y + first.height ||
      first.y >= second.y + second.height;
    expect(apart).toBe(true);
  });
});
