import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RankRuler } from './RankRuler';

class IdleObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}
beforeEach(() => vi.stubGlobal('IntersectionObserver', IdleObserver));
afterEach(() => vi.unstubAllGlobals());

describe('RankRuler', () => {
  it('draws a tick a team, the magnet on the rank and the bracket over the range, 1st on the left', () => {
    const { container, getByTestId } = render(<RankRuler rank={2} lo={1} hi={3} of={4} />);
    expect(container.querySelectorAll('[data-tick]')).toHaveLength(4);
    // Four cells of 25%: ranks 1 to 3 cover the first 75%, and rank 2 is centred at 37.5%.
    const bracket = container.querySelector<HTMLElement>('[data-bracket]')!;
    expect(bracket.style.left).toBe('0%');
    expect(bracket.style.width).toBe('75%');
    const magnet = container.querySelector<HTMLElement>('[data-magnet]')!.parentElement!;
    expect(magnet.style.left).toBe('37.5%');
    expect(getByTestId('rank-ruler')).toHaveAttribute('aria-hidden', 'true');
    expect(getByTestId('rank-ruler')).toHaveTextContent('1st4th');
  });

  it('is in its final place at once with reduced motion', () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    const { container } = render(<RankRuler rank={1} lo={1} hi={1} of={20} />);
    expect(container.querySelector('[data-reveal]')).toBeNull();
    expect(container.querySelector<HTMLElement>('[data-bracket]')!.style.width).toBe('5%');
  });
});
