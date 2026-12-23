import { describe, expect, it } from 'vitest';
import { makeCaseStudy } from '@/test/case-study';
import { dropSteps, revealData, revealSteps, waitingSteps, type Step } from './reveal-timeline';
import { landingOrder } from './story';

const study = makeCaseStudy();
const data = revealData(study);
const boards = [data.boards.horizontal, data.boards.vertical];
const id = (s: Step) => `${s.part}:${s.player ?? ''}`;
const find = (steps: Step[], part: Step['part'], player?: string) =>
  steps.find((s) => s.part === part && s.player === player)!;
const last = (s: Step) => s.keyframes.at(-1)!;

describe('reveal timeline', () => {
  it('sends the players over in landing order, a hit drawn small until it lands', () => {
    for (const board of boards) {
      expect(board.movers.map((m) => m.key)).toEqual(landingOrder(study.players).map((p) => p.key));
      // A ring takes room on the flat board, so there a hit starts scaled up to match.
      for (const m of board.movers) expect(m.grow >= 1 && (m.hit || m.grow === 1)).toBe(true);
    }
    expect(data.boards.horizontal.movers[0]!.dx).toBeCloseTo(-60);
    expect(data.boards.vertical.movers[0]!.dy).toBeCloseTo(-56);
  });

  it('starts one crossing every 0.8 s from 1.2 s and ends at about 4.5 s', () => {
    const { steps, duration, dates } = revealSteps(data.boards.horizontal);
    const trails = data.boards.horizontal.movers.map((m) => find(steps, 'trail', m.key).delay);
    expect(trails).toEqual([1200, 2000, 2800]);
    expect(find(steps, 'halfway').delay).toBe(600);
    expect(find(steps, 'cover').delay).toBe(800);
    expect(dates).toEqual({ from: 600, to: 3800 });
    expect(duration).toBe(4500);
    for (const s of steps) expect(s.delay + s.duration).toBeLessThanOrEqual(duration);
  });

  it('gives each element one track a phase, with offsets in order', () => {
    for (const board of boards) {
      for (const steps of [waitingSteps(board), revealSteps(board).steps]) {
        expect(new Set(steps.map(id)).size).toBe(steps.length);
        for (const s of steps) {
          const offsets = s.keyframes.map((k) => k.offset as number);
          expect(offsets[0]).toBe(0);
          expect(offsets.at(-1)).toBe(1);
          expect([...offsets].sort((a, b) => a - b)).toEqual(offsets);
        }
      }
    }
  });

  it('hands over without a jump from waiting to drop to reveal', () => {
    const board = data.boards.horizontal;
    const waiting = waitingSteps(board);
    const { steps } = revealSteps(board);
    for (const m of board.movers) {
      const drop = find(dropSteps(m), 'magnet', m.key);
      expect(last(drop).transform).toBe(find(steps, 'magnet', m.key).keyframes[0]!.transform);
      expect(find(waiting, 'magnet', m.key).keyframes[0]!.opacity).toBe(0);
    }
    for (const s of steps) {
      const held = waiting.find((w) => id(w) === id(s));
      // What waits out of sight stays out of sight until its own moment.
      if (held && s.part !== 'magnet' && s.part !== 'start-name')
        expect(s.keyframes[0]!.opacity).toBe(held.keyframes[0]!.opacity);
    }
  });

  it('ends every track on the finished drawing', () => {
    const opacity: Partial<Record<Step['part'], number>> = {
      solid: 0,
      'start-name': 0,
      'halfway-dash': 0,
      cover: 0,
      sweep: 0,
      dim: 0,
      'start-ring': 0.55,
      trail: 0.7,
    };
    for (const s of revealSteps(data.boards.vertical).steps) {
      const end = last(s);
      if (s.part !== 'shadow' && s.part !== 'magnet')
        expect([s.part, end.opacity]).toEqual([s.part, opacity[s.part] ?? 1]);
      if (s.part === 'magnet') expect(end.transform).toBe('translate(0px, 0px) scale(1)');
      if (s.part === 'trail' || s.part === 'hit-line') expect(end.strokeDashoffset).toBe(0);
    }
  });
});
