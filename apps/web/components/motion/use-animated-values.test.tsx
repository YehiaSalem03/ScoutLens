import { render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAnimatedValues } from './use-animated-values';

function media(reduced: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduced && query.includes('prefers-reduced-motion'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

/** jsdom has no IntersectionObserver. Nothing scrolls into view unless a test sets `onScreen`. */
let onScreen = false;
class IdleObserver {
  constructor(private cb: IntersectionObserverCallback) {}
  observe(el: Element) {
    if (!onScreen) return;
    queueMicrotask(() =>
      this.cb(
        [{ isIntersecting: true, intersectionRatio: 1, target: el } as IntersectionObserverEntry],
        this as unknown as IntersectionObserver,
      ),
    );
  }
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}

beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', IdleObserver);
  media(false);
});
afterEach(() => {
  onScreen = false;
  vi.unstubAllGlobals();
});

/** Records every array the hook handed back, in render order. */
function Probe({ target, log, delay = 0 }: { target: number[]; log: number[][]; delay?: number }) {
  const { ref, values } = useAnimatedValues(target, { duration: 0.08, delay });
  log.push([...values]);
  return (
    <div ref={ref as React.RefObject<HTMLDivElement>} data-testid="probe">
      {values.join(',')}
    </div>
  );
}

/** Waits for the grow-in to start (the arrays leave the target) and then land again. */
async function grown(log: number[][], el: HTMLElement, text: RegExp) {
  await waitFor(() => expect(log.some((v) => v.every((n) => n === 0))).toBe(true));
  await waitFor(() => expect(el).toHaveTextContent(text));
}

describe('useAnimatedValues', () => {
  it('returns the target itself until the element is on screen', async () => {
    const log: number[][] = [];
    const target = [40, 80];
    const { getByTestId } = render(<Probe target={target} log={log} />);
    expect(getByTestId('probe')).toHaveTextContent('40,80');
    await new Promise((r) => setTimeout(r, 40));
    expect(log.every((v) => v[0] === 40 && v[1] === 80)).toBe(true);
  });

  it('grows from 0 to the target once on screen, and ends exactly on it', async () => {
    onScreen = true;
    const log: number[][] = [];
    const { getByTestId } = render(<Probe target={[40, 80]} log={log} />);
    await grown(log, getByTestId('probe'), /^40,80$/);
    expect(log.some((v) => v[0] === 0 && v[1] === 0)).toBe(true);
    expect(log.some((v) => v[0]! > 0 && v[0]! < 40)).toBe(true);
  });

  it('morphs from where the numbers are to a new target', async () => {
    onScreen = true;
    const log: number[][] = [];
    const { getByTestId, rerender } = render(<Probe target={[40, 80]} log={log} />);
    await grown(log, getByTestId('probe'), /^40,80$/);
    log.length = 0;
    rerender(<Probe target={[60, 20]} log={log} />);
    await waitFor(() => expect(getByTestId('probe')).toHaveTextContent(/^60,20$/));
    // Slid between the two sets, never back through 0.
    expect(log.some((v) => v[0]! > 40 && v[0]! < 60 && v[1]! > 20 && v[1]! < 80)).toBe(true);
    expect(log.every((v) => v[0]! >= 40 && v[1]! >= 20)).toBe(true);
  });

  it('grows only the new axes from 0 when the length changes', async () => {
    onScreen = true;
    const log: number[][] = [];
    const { getByTestId, rerender } = render(<Probe target={[40]} log={log} />);
    await grown(log, getByTestId('probe'), /^40$/);
    log.length = 0;
    rerender(<Probe target={[40, 70]} log={log} />);
    await waitFor(() => expect(getByTestId('probe')).toHaveTextContent(/^40,70$/));
    expect(log.some((v) => v[0] === 40 && v[1]! < 70)).toBe(true);
  });

  it('shows the target at once with reduced motion', async () => {
    media(true);
    onScreen = true;
    const log: number[][] = [];
    render(<Probe target={[40, 80]} log={log} />);
    await new Promise((r) => setTimeout(r, 40));
    expect(log.every((v) => v[0] === 40 && v[1] === 80)).toBe(true);
  });
});
