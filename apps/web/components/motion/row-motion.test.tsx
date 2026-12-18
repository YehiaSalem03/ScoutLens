import { render, renderHook } from '@testing-library/react';
import { domMax, LazyMotion } from 'motion/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Fill } from './Fill';
import { LAYOUT_ROW_LIMIT, useRowMotion } from './row-motion';

function media(reduced: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduced && query.includes('prefers-reduced-motion'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}
/** jsdom has no IntersectionObserver; nothing scrolls into view here. */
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

describe('useRowMotion', () => {
  it('staggers the first twelve rows 35 ms apart and shows the rest at once', () => {
    media(false);
    const third = renderHook(() => useRowMotion(2, 20)).result.current;
    const late = renderHook(() => useRowMotion(12, 20)).result.current;
    expect(third.transition?.delay).toBeCloseTo(0.07);
    expect(late.transition?.duration).toBe(0);
    expect(late.transition?.delay).toBe(0);
  });

  it('slides rows into their new order only on pages of 50 rows or fewer', () => {
    media(false);
    expect(renderHook(() => useRowMotion(0, LAYOUT_ROW_LIMIT)).result.current.layout).toBe(
      'position',
    );
    expect(renderHook(() => useRowMotion(0, LAYOUT_ROW_LIMIT + 1)).result.current.layout).toBe(
      false,
    );
  });

  it('adds no motion with reduced motion', () => {
    media(true);
    expect(renderHook(() => useRowMotion(0, 20)).result.current).toEqual({});
  });
});

describe('Fill', () => {
  const wrap = ({ children }: { children: ReactNode }) => (
    <LazyMotion features={domMax} strict>
      {children}
    </LazyMotion>
  );

  it('is always as wide as its value, animated or not', () => {
    media(false);
    const { container, rerender } = render(<Fill pct={62.4} className="bar" />, {
      wrapper: wrap,
    });
    expect(container.querySelector('.bar')).toHaveStyle({ width: '62.4%' });
    rerender(<Fill pct={62.4} animate className="bar" />);
    expect(container.querySelector('.bar')).toHaveStyle({ width: '62.4%' });
    // The animated bar starts collapsed but keeps its real width, and is shown whole when motion is off.
    expect(container.querySelector('.bar')).toHaveAttribute('data-reveal');
  });

  it('keeps the value inside 0 to 100', () => {
    media(false);
    const { container } = render(<Fill pct={140} className="bar" />, { wrapper: wrap });
    expect(container.querySelector('.bar')).toHaveStyle({ width: '100%' });
  });

  it('is a plain bar with reduced motion', () => {
    media(true);
    const { container } = render(<Fill pct={30} animate className="bar" />, { wrapper: wrap });
    expect(container.querySelector('.bar')).not.toHaveAttribute('data-reveal');
    expect(container.querySelector('.bar')).toHaveStyle({ width: '30%' });
  });
});
