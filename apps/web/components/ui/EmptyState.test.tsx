import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EmptyState } from './EmptyState';

describe('EmptyState board art', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('bobs its magnet only while the board is on screen', () => {
    let report: (isIntersecting: boolean) => void = () => {};
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(cb: (entries: { isIntersecting: boolean }[]) => void) {
          report = (isIntersecting) => cb([{ isIntersecting }]);
        }
        observe() {}
        disconnect() {}
      },
    );
    const { container } = render(<EmptyState art="board">Nothing here.</EmptyState>);
    expect(container.querySelector('.sl-bob')).toBeNull();
    act(() => report(true));
    expect(container.querySelectorAll('.sl-bob')).toHaveLength(1);
    act(() => report(false));
    expect(container.querySelector('.sl-bob')).toBeNull();
  });
});
