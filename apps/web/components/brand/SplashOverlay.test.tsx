import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Splash } from './SplashOverlay';
import { onSplashDone, SPLASH_EVENT, SPLASH_KEY } from './splash';

// The animation itself is Motion's business; here it never finishes, so only skipping ends it.
vi.mock('motion/react', () => ({
  animate: () => ({ stop: () => {}, then: () => {} }),
}));

/** Stubs matchMedia: each listed query matches, every other one does not. */
function media(matching: string[]) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: matching.some((q) => query.includes(q)),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

const html = () => document.documentElement;

beforeEach(() => {
  media([]);
  vi.stubGlobal('navigator', { ...navigator, webdriver: false });
  window.sessionStorage.clear();
  html().className = '';
});

afterEach(() => {
  vi.unstubAllGlobals();
  html().className = '';
});

describe('Splash', () => {
  it('renders nothing for a visitor who asked for reduced motion', () => {
    media(['prefers-reduced-motion']);
    const { container } = render(<Splash />);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders nothing once the session flag is set', () => {
    window.sessionStorage.setItem(SPLASH_KEY, '1');
    const { container } = render(<Splash />);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders nothing when the pre-paint script marked it skipped', () => {
    html().classList.add('splash-skip');
    const { container } = render(<Splash />);
    expect(container).toBeEmptyDOMElement();
  });

  it('plays on a first visit: hidden from assistive tech, header glass held back', () => {
    const { container } = render(<Splash />);
    const overlay = container.querySelector('[data-splash]');
    expect(overlay).toHaveAttribute('aria-hidden', 'true');
    expect(html()).toHaveClass('splash-running');
  });

  it('finishes on a key press: sets the flag, fires the event, removes the overlay', () => {
    const done = vi.fn();
    window.addEventListener(SPLASH_EVENT, done);
    const { container } = render(<Splash />);
    expect(container.querySelector('[data-splash]')).not.toBeNull();

    act(() => {
      fireEvent.keyDown(window, { key: 'a' });
    });

    expect(window.sessionStorage.getItem(SPLASH_KEY)).toBe('1');
    expect(done).toHaveBeenCalledTimes(1);
    expect(container.querySelector('[data-splash]')).toBeNull();
    expect(html()).toHaveClass('splash-done');
    expect(html()).not.toHaveClass('splash-running');
    window.removeEventListener(SPLASH_EVENT, done);
  });
});

describe('onSplashDone', () => {
  it('calls back at once when the splash is skipped', () => {
    html().classList.add('splash-skip');
    const cb = vi.fn();
    onSplashDone(cb);
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it('waits for the event while the splash runs, then calls back once', () => {
    html().classList.add('splash-running');
    const cb = vi.fn();
    onSplashDone(cb);
    expect(cb).not.toHaveBeenCalled();
    window.dispatchEvent(new Event(SPLASH_EVENT));
    window.dispatchEvent(new Event(SPLASH_EVENT));
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it('stops listening when unsubscribed', () => {
    html().classList.add('splash-running');
    const cb = vi.fn();
    onSplashDone(cb)();
    window.dispatchEvent(new Event(SPLASH_EVENT));
    expect(cb).not.toHaveBeenCalled();
  });
});
