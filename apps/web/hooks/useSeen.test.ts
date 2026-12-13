import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSeen } from './useSeen';

let notify: (isIntersecting: boolean) => void;
let options: IntersectionObserverInit | undefined;
const observe = vi.fn();
const disconnect = vi.fn();

class FakeObserver {
  constructor(callback: IntersectionObserverCallback, init?: IntersectionObserverInit) {
    options = init;
    notify = (isIntersecting) =>
      callback(
        [{ isIntersecting } as IntersectionObserverEntry],
        this as unknown as IntersectionObserver,
      );
  }
  observe = observe;
  disconnect = disconnect;
}

beforeEach(() => {
  observe.mockReset();
  disconnect.mockReset();
  document.body.innerHTML = '<div id="card-x"></div>';
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('useSeen', () => {
  it('turns true when the element comes near the viewport, stays true and stops observing', () => {
    vi.stubGlobal('IntersectionObserver', FakeObserver);
    const { result } = renderHook(() => useSeen('card-x'));
    expect(result.current).toBe(false);
    expect(options).toEqual({ rootMargin: '200px' });
    expect(observe).toHaveBeenCalledWith(document.getElementById('card-x'));

    act(() => notify(false));
    expect(result.current).toBe(false);
    expect(disconnect).not.toHaveBeenCalled();

    act(() => notify(true));
    expect(result.current).toBe(true);
    expect(disconnect).toHaveBeenCalled();

    act(() => notify(false));
    expect(result.current).toBe(true);
  });

  it('is true when IntersectionObserver is not available', () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    const { result } = renderHook(() => useSeen('card-x'));
    expect(result.current).toBe(true);
  });
});
