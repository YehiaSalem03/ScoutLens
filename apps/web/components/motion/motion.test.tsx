import { render, renderHook, screen, waitFor } from '@testing-library/react';
import { domAnimation, LazyMotion } from 'motion/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signed } from '@/lib/format';
import { dur, ease, spring, STAGGER_CAP } from '@/lib/motion';
import { useReducedMotion } from '@/lib/use-reduced-motion';
import { ChalkPath, linePath } from './ChalkPath';
import { GlassLoupe } from './GlassLoupe';
import { MagnetDrop } from './MagnetDrop';
import { Reveal } from './Reveal';
import { Stagger } from './Stagger';
import { TiltCard } from './TiltCard';
import { Ticker } from './Ticker';

/**
 * jsdom cannot upgrade NumberFlow's custom element (its re-render calls methods the element does
 * not have), so the library is a plain element that keeps the props Ticker passes it. What the
 * real element does with `aria-label` is checked in a browser by e2e/home.spec.ts.
 */
vi.mock('@number-flow/react', () => ({
  default: (props: { value: number; 'aria-label'?: string }) => {
    const Host = 'number-flow-react' as unknown as React.ElementType;
    return <Host data-value={props.value} aria-label={props['aria-label']} />;
  },
}));

/** The app wraps everything in LazyMotion strict; the tests do the same. */
function Wrap({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={domAnimation} strict>
      {children}
    </LazyMotion>
  );
}

/** Stubs matchMedia: each listed query matches, every other one does not. */
function media(matching: string[]) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: matching.some((q) => query.includes(q)),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}
const REDUCED = 'prefers-reduced-motion';
const FINE = 'pointer: fine';

/**
 * jsdom has no IntersectionObserver. Nothing scrolls into view unless a test sets `onScreen`.
 * Motion keeps one observer per option set for the whole file, so the switch lives here, not in a
 * subclass a later test could never reach.
 */
let onScreen = false;
class IdleObserver {
  constructor(private cb: IntersectionObserverCallback) {}
  observe(el: Element) {
    if (!onScreen) return;
    // Like the real thing, report after the caller has finished setting up.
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

beforeEach(() => vi.stubGlobal('IntersectionObserver', IdleObserver));
afterEach(() => {
  onScreen = false;
  vi.unstubAllGlobals();
});

describe('shared motion values', () => {
  it('keeps the springs, durations and easings the design names', () => {
    expect(spring.magnet).toMatchObject({ type: 'spring', stiffness: 520, damping: 30, mass: 0.9 });
    expect(spring.soft.stiffness).toBe(220);
    expect(spring.tilt.damping).toBe(20);
    expect(dur.count).toBe(1.4);
    expect(ease.chalk).toEqual([0.65, 0, 0.35, 1]);
    expect(STAGGER_CAP).toBe(12);
  });
});

describe('useReducedMotion', () => {
  it('is false when there is no setting to read', () => {
    expect(renderHook(() => useReducedMotion()).result.current).toBe(false);
  });
  it('follows the OS setting', () => {
    media([REDUCED]);
    expect(renderHook(() => useReducedMotion()).result.current).toBe(true);
  });
});

describe('Ticker', () => {
  it('renders the exact formatted value, from the same formatter the screen uses', () => {
    render(<Ticker value={17.04} format={(n) => signed(n, 1)} />);
    expect(screen.getByText('+17.0')).toBeInTheDocument();
  });
  it('keeps the same final text with reduced motion', () => {
    media([REDUCED]);
    render(<Ticker value={550} prefix="~" suffix=" players" />);
    expect(screen.getByText('~550 players')).toBeInTheDocument();
  });
});

describe('Ticker accessible label', () => {
  it('gives the rolling number a label with its exact final value, from the first frame', async () => {
    onScreen = true;
    const { container } = render(
      <Ticker
        value={17.04}
        format={(n) => signed(n, 1)}
        options={{ minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: 'exceptZero' }}
      />,
    );
    const host = await waitFor(() => {
      const el = container.querySelector('number-flow-react');
      expect(el).not.toBeNull();
      return el as Element;
    });
    // Whatever the digits are painting, the label is the final value, never a mid-roll number.
    expect(host).toHaveAttribute('aria-label', '+17.0');
  });

  it('keeps prefix and suffix in the label', async () => {
    onScreen = true;
    const { container } = render(<Ticker value={550} prefix="~" suffix=" players" />);
    const host = await waitFor(() => {
      const el = container.querySelector('number-flow-react');
      expect(el).not.toBeNull();
      return el as Element;
    });
    expect(host).toHaveAttribute('aria-label', '~550 players');
  });
});

describe('Reveal', () => {
  it('has its content in the DOM and starts hidden until scrolled into view', () => {
    render(<Reveal>Section body</Reveal>, { wrapper: Wrap });
    const el = screen.getByText('Section body');
    expect(el).toHaveAttribute('data-reveal');
    // Motion writes 0.001, not 0, so the element stays paintable.
    expect(Number(el.style.opacity)).toBeLessThan(0.01);
  });
  it('shows its resting state at once with reduced motion', () => {
    media([REDUCED]);
    render(<Reveal>Section body</Reveal>, { wrapper: Wrap });
    expect(Number(screen.getByText('Section body').style.opacity || 1)).toBe(1);
  });
});

describe('Stagger', () => {
  it('keeps list semantics and the order of its children', () => {
    render(
      <Stagger as="ul">
        <span>a</span>
        <span>b</span>
        <span>c</span>
      </Stagger>,
      { wrapper: Wrap },
    );
    const items = screen.getAllByRole('listitem');
    expect(items.map((li) => li.textContent)).toEqual(['a', 'b', 'c']);
  });
  it('renders every child even past the stagger cap', () => {
    const rows = Array.from({ length: STAGGER_CAP + 5 }, (_, i) => <span key={i}>row {i}</span>);
    render(<Stagger>{rows}</Stagger>, { wrapper: Wrap });
    expect(screen.getAllByText(/^row \d+$/)).toHaveLength(STAGGER_CAP + 5);
  });
});

describe('ChalkPath', () => {
  const draw = () =>
    render(
      <svg>
        <ChalkPath d={linePath(0, 0, 10, 0)} stroke="white" data-testid="p" />
      </svg>,
      { wrapper: Wrap },
    ).getByTestId('p');

  it('builds a straight line as a path', () => {
    expect(linePath(1, 2, 3, 4)).toBe('M1 2L3 4');
  });
  it('ends on exactly the path it was given, and starts undrawn', () => {
    const path = draw();
    expect(path).toHaveAttribute('d', 'M0 0L10 0');
    expect(path).toHaveAttribute('data-chalk');
    expect(path.getAttribute('stroke-dasharray')).toBe('0 1');
  });
  it('is fully drawn with reduced motion', () => {
    media([REDUCED]);
    expect(draw().getAttribute('stroke-dasharray')).not.toBe('0 1');
  });
});

describe('MagnetDrop', () => {
  it('renders its magnet, with a landing ring only when motion is allowed', () => {
    const { container, unmount } = render(
      <MagnetDrop>
        <b>magnet</b>
      </MagnetDrop>,
      { wrapper: Wrap },
    );
    expect(screen.getByText('magnet')).toBeInTheDocument();
    expect(container.querySelectorAll('[aria-hidden="true"]')).toHaveLength(1);
    unmount();

    media([REDUCED]);
    const calm = render(
      <MagnetDrop>
        <b>magnet</b>
      </MagnetDrop>,
      { wrapper: Wrap },
    );
    expect(calm.container.querySelectorAll('[aria-hidden="true"]')).toHaveLength(0);
  });
});

describe('TiltCard', () => {
  it('is a plain box on touch, and with reduced motion', () => {
    const touch = render(<TiltCard>card</TiltCard>, { wrapper: Wrap });
    expect(touch.container.querySelector('[aria-hidden="true"]')).toBeNull();
    touch.unmount();

    media([FINE, REDUCED]);
    const calm = render(<TiltCard>card</TiltCard>, { wrapper: Wrap });
    expect(calm.container.querySelector('[aria-hidden="true"]')).toBeNull();
  });
  it('adds the sheen layer on a pointer that can hover', () => {
    media([FINE]);
    const { container } = render(<TiltCard>card</TiltCard>, { wrapper: Wrap });
    expect(screen.getByText('card')).toBeInTheDocument();
    expect(container.querySelector('[aria-hidden="true"]')).not.toBeNull();
  });
});

describe('GlassLoupe', () => {
  const pitch = () =>
    render(
      <svg>
        <g id="marks">
          <circle cx="1" cy="1" r="1" />
        </g>
        <GlassLoupe />
      </svg>,
    ).container;

  it('draws nothing on touch or with reduced motion', () => {
    expect(pitch().querySelector('use')).toBeNull();
    vi.stubGlobal('matchMedia', undefined);
    media([FINE, REDUCED]);
    expect(pitch().querySelector('use')).toBeNull();
  });
  it('is a hidden, decorative magnifier of the marks layer on a mouse', () => {
    media([FINE]);
    const container = pitch();
    expect(container.querySelector('use')).toHaveAttribute('href', '#marks');
    const glass = container.querySelector('g[aria-hidden="true"]');
    expect(glass).toHaveAttribute('opacity', '0');
    expect(glass).toHaveAttribute('pointer-events', 'none');
  });
});
