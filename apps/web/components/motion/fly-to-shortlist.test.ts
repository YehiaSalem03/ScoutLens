import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flyToShortlist } from './fly-to-shortlist';

const rect = (left: number, top: number, size = 32) =>
  ({ left, top, width: size, height: size }) as DOMRect;

const flights = () => document.querySelectorAll('[data-testid="shortlist-flight"]');

let animations: { onfinish?: () => void }[] = [];

beforeEach(() => {
  animations = [];
  // jsdom has no Web Animations API.
  HTMLElement.prototype.animate = vi.fn(() => {
    const a = {};
    animations.push(a);
    return a as Animation;
  });
  const link = document.createElement('a');
  link.setAttribute('data-shortlist-target', '');
  link.getBoundingClientRect = () => rect(900, 10);
  document.body.append(link);
});

afterEach(() => {
  document.body.innerHTML = '';
  delete (HTMLElement.prototype as Partial<HTMLElement>).animate;
  vi.unstubAllGlobals();
});

describe('flyToShortlist', () => {
  it('flies one hidden magnet to the shortlist link and removes it at the end', () => {
    flyToShortlist(rect(100, 400));
    expect(flights()).toHaveLength(1);
    expect(flights()[0]).toHaveAttribute('aria-hidden', 'true');
    animations[0]!.onfinish?.();
    expect(flights()).toHaveLength(0);
  });

  it('does nothing under reduced motion', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    flyToShortlist(rect(100, 400));
    expect(flights()).toHaveLength(0);
  });

  it('does nothing without a source or a visible target', () => {
    flyToShortlist(undefined);
    flyToShortlist(rect(0, 0, 0));
    document.body.innerHTML = '';
    flyToShortlist(rect(100, 400));
    expect(flights()).toHaveLength(0);
  });
});
