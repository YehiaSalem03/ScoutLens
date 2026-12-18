import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCard } from '@/test/factories';
import { KeyMetricsVisual } from './KeyMetrics';

/** jsdom cannot upgrade NumberFlow's custom element, so the library is a plain element with its label. */
vi.mock('@number-flow/react', () => ({
  default: (props: { value: number; 'aria-label'?: string }) => {
    const Host = 'number-flow-react' as unknown as React.ElementType;
    return <Host data-value={props.value} aria-label={props['aria-label']} />;
  },
}));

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
  onScreen = false;
  vi.stubGlobal('IntersectionObserver', IdleObserver);
});
afterEach(() => vi.unstubAllGlobals());

const row = (over: Record<string, unknown>) => ({
  metric_id: 'np_goals',
  label: 'Non-penalty goals',
  unit: 'per 90',
  kind: 'per90',
  total: null,
  per90: 0.31,
  percentile: 48,
  percentile_lo: 20,
  percentile_hi: 80,
  estimated: false,
  ...over,
});
const card = (rows: Record<string, unknown>[], meta: Record<string, unknown> = {}) =>
  makeCard({ id: 'key_metrics_table', title: 'Key metrics', type: 'table', rows, meta });

describe('KeyMetricsVisual', () => {
  it('shows a published row at once, with its range', () => {
    const { container } = render(<KeyMetricsVisual card={card([row({})])} />);
    expect(screen.getByRole('meter', { name: 'Non-penalty goals' })).toHaveAttribute(
      'aria-valuetext',
      '48th percentile, 80% range 20th to 80th',
    );
    expect(container.querySelector('[data-interval]')).not.toBeNull();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('keeps estimates for a player under the bar behind a toggle, marked with a tilde', async () => {
    render(<KeyMetricsVisual card={card([row({ estimated: true })], { minutes: 320 })} />);
    const toggle = screen.getByRole('button', { name: 'Show estimates (320 minutes played)' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(toggle);
    expect(screen.getByRole('button', { name: 'Hide estimates' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(screen.getByText('~0.31 per 90')).toBeVisible();
  });

  it('prints the same figures whether or not the bars have animated in', async () => {
    onScreen = true;
    const { container } = render(<KeyMetricsVisual card={card([row({})])} />);
    // The percentile rolls (NumberFlow), but it is labelled with its exact value for assistive tech.
    expect(await screen.findByLabelText('48')).toBeInTheDocument();
    expect(screen.getByText('0.31 per 90')).toBeVisible();
    expect(container.querySelector('[data-interval]')).not.toBeNull();
  });

  it('settles the whisker on its exact span from its own left edge', () => {
    const { container } = render(<KeyMetricsVisual card={card([row({})])} />);
    const whisker = container.querySelector<HTMLElement>('[data-interval]');
    expect(whisker?.style.transformOrigin).toBe('20% 50%');
    const bar = whisker?.querySelector<HTMLElement>('span');
    expect(bar?.style.left).toBe('20%');
    expect(bar?.style.width).toBe('60%');
  });
});
