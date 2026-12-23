import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCaseStudy } from '@/test/case-study';
import { dayLabel } from './format';
import { PlayerCards } from './PlayerCards';
import { startReveal } from './reveal';
import { revealData } from './reveal-timeline';
import { PINNED_QUERY, WIDE_QUERY } from './RevealLoader';
import { SeasonBoard } from './SeasonBoard';

vi.mock('next/link', () => ({ default: (props: object) => <a {...props} /> }));

const study = makeCaseStudy();
const data = revealData(study);
const HEIGHT = 900;

/** A clock-driven stand-in for the Web Animations API, which jsdom lacks. */
class FakeAnimation {
  static live = new Set<FakeAnimation>();
  playState: AnimationPlayState = 'idle';
  onfinish: (() => void) | null = null;
  private at = 0;
  private since = 0;
  private timer?: ReturnType<typeof setTimeout>;
  readonly end: number;

  constructor(
    readonly el: Element,
    options: KeyframeAnimationOptions,
  ) {
    this.end = Number(options.delay ?? 0) + Number(options.duration);
    FakeAnimation.live.add(this);
  }
  get currentTime() {
    return this.playState === 'running' ? this.at + Date.now() - this.since : this.at;
  }
  set currentTime(value: number) {
    this.at = value;
    this.since = Date.now();
  }
  play() {
    this.since = Date.now();
    this.playState = 'running';
    this.timer = setTimeout(() => this.finish(), this.end - this.at);
  }
  pause() {
    this.at = this.currentTime;
    clearTimeout(this.timer);
    this.playState = 'paused';
  }
  finish() {
    clearTimeout(this.timer);
    this.at = this.end;
    this.playState = 'finished';
    this.onfinish?.();
  }
  cancel() {
    clearTimeout(this.timer);
    this.playState = 'idle';
    FakeAnimation.live.delete(this);
  }
}

/** Where things are, in viewport pixels; the tests "scroll" by changing these. */
let stageBottom: number;
let boardTop: number;
let cardTops: number[];
let phoneMagnetTop: number | null;
let media: Record<string, { matches: boolean; listeners: Set<() => void> }>;
let hidden: boolean;
let stop: () => void;

const box = (top: number, height: number) =>
  ({ top, height, bottom: top + height, left: 0, right: 100, width: 100 }) as DOMRect;

function setMedia(query: string, matches: boolean) {
  media[query]!.matches = matches;
  for (const listener of media[query]!.listeners) listener();
}

beforeEach(() => {
  vi.useFakeTimers();
  stageBottom = 5000;
  boardTop = 1000;
  cardTops = [2000, 3000, 4000];
  phoneMagnetTop = null;
  hidden = false;
  media = Object.fromEntries(
    [PINNED_QUERY, WIDE_QUERY].map((q) => [q, { matches: true, listeners: new Set() }]),
  );
  const at = (query: string) => (media[query] ??= { matches: false, listeners: new Set() });
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() {
      return at(query).matches;
    },
    addEventListener: (_: string, f: () => void) => at(query).listeners.add(f),
    removeEventListener: (_: string, f: () => void) => at(query).listeners.delete(f),
  }));
  vi.stubGlobal('innerHeight', HEIGHT);
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  Element.prototype.animate = function (this: Element, _, options) {
    return new FakeAnimation(this, options as KeyframeAnimationOptions) as unknown as Animation;
  };
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const part = this.getAttribute('data-part');
    if (part === 'stage') return box(stageBottom - 5000, 5000);
    if (this.getAttribute('data-orientation') === 'horizontal') return box(150, 600);
    if (part === 'board') return box(boardTop, 800);
    // The dates and axis labels above the drawing.
    if (this.parentElement?.getAttribute('data-part') === 'board') return box(110, 640);
    // A magnet's starting place, on a phone's upright drawing.
    if (part === 'magnet' && phoneMagnetTop !== null) return box(phoneMagnetTop, 40);
    const card = this.parentElement?.getAttribute('data-part') === 'card' && this.parentElement;
    if (card) return box(cardTops[[...card.parentElement!.children].indexOf(card)]!, 500);
    return box(0, 0);
  });
});

afterEach(() => {
  stop?.();
  FakeAnimation.live.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  Reflect.deleteProperty(Element.prototype, 'animate');
  document.documentElement.classList.remove('no-motion');
});

function start() {
  // The board's own loader stays out of it: these tests drive the controller themselves.
  media[PINNED_QUERY]!.matches = false;
  const { container } = render(
    <div data-part="stage">
      <SeasonBoard study={study} />
      <PlayerCards study={study} />
    </div>,
  );
  media[PINNED_QUERY]!.matches = true;
  const stage = container.querySelector<HTMLElement>('[data-part="stage"]')!;
  const server = stage.innerHTML;
  stop = startReveal(stage, data);
  const scroll = () => {
    window.dispatchEvent(new Event('scroll'));
    vi.advanceTimersByTime(20);
  };
  const state = () => stage.dataset.revealState;
  const date = () => stage.querySelector('span[data-part="date"]')!.textContent;
  const on = (selector: string) => [...FakeAnimation.live].filter((a) => a.el.matches(selector));
  return { stage, server, scroll, state, date, on };
}

/** Every card past the top third, as when the reader reaches the end of them. */
const passAll = () => {
  boardTop = 56;
  cardTops = [-2000, -1200, -400];
};

describe('reveal', () => {
  it('leaves a board that is on screen alone', () => {
    boardTop = 300;
    const { state, scroll } = start();
    expect(state()).toBe('finished');
    scroll();
    expect(FakeAnimation.live.size).toBe(0);
  });

  it('rewinds only once the board is wholly below the viewport', () => {
    boardTop = HEIGHT - 1;
    const { state, scroll, date } = start();
    expect(state()).toBe('finished');
    boardTop = HEIGHT;
    scroll();
    expect(state()).toBe('waiting');
    expect(date()).toBe(dayLabel(study.freeze_date));
    expect([...FakeAnimation.live].every((a) => a.playState === 'paused')).toBe(true);
  });

  it('drops each magnet once, as its card passes 65% of the height', () => {
    const { state, scroll, on } = start();
    const first = '[data-part="magnet"][data-player="mahrez"]';
    boardTop = 56;
    cardTops = [HEIGHT * 0.65 - 249, 1400, 2400];
    scroll();
    expect(state()).toBe('waiting');
    cardTops[0] = HEIGHT * 0.65 - 251;
    scroll();
    expect(state()).toBe('dropping');
    // Held and falling, in both drawings.
    expect(on(first)).toHaveLength(4);
    scroll();
    expect(on(first)).toHaveLength(4);
  });

  it('on a phone waits for the card to clear the middle of the board', () => {
    media[WIDE_QUERY]!.matches = false;
    const { state, scroll } = start();
    boardTop = 56;
    cardTops = [-40, 900, 1800];
    scroll();
    expect(state()).toBe('waiting');
    cardTops[0] = -50;
    scroll();
    expect(state()).toBe('dropping');
  });

  it('on a phone also waits for the card to clear the spot the magnet lands on', () => {
    media[WIDE_QUERY]!.matches = false;
    phoneMagnetTop = 100;
    const { state, scroll } = start();
    boardTop = 56;
    cardTops = [-200, 900, 1800];
    scroll();
    expect(state()).toBe('waiting');
    cardTops[0] = 99 - 500;
    scroll();
    expect(state()).toBe('dropping');
  });

  it('plays once when the last card clears, then leaves the server markup', () => {
    const { stage, server, state, scroll, date } = start();
    passAll();
    scroll();
    expect(state()).toBe('playing');
    vi.advanceTimersByTime(1500);
    expect(date()).not.toBe(dayLabel(study.matches.last_date!));
    expect(date()).not.toBe(dayLabel(study.freeze_date));
    vi.advanceTimersByTime(3100);
    expect(state()).toBe('done');
    expect(FakeAnimation.live.size).toBe(0);
    expect(stage.innerHTML).toBe(server);
    cardTops = [2000, 3000, 4000];
    boardTop = 1000;
    scroll();
    expect(state()).toBe('done');
  });

  it('waits for the last card to be off the board and its labels', () => {
    const { state, scroll } = start();
    passAll();
    // In the top third, but still over the board.
    cardTops[2] = 120 - 500;
    scroll();
    expect(state()).toBe('dropping');
    cardTops[2] = 109 - 500;
    scroll();
    expect(state()).toBe('playing');
  });

  it('finishes at once when scrolled or jumped past', () => {
    const { state, scroll } = start();
    stageBottom = 40;
    scroll();
    expect(state()).toBe('done');
    expect(FakeAnimation.live.size).toBe(0);
  });

  it('pauses with a hidden tab and resumes', () => {
    const { state, scroll } = start();
    passAll();
    scroll();
    hidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(60_000);
    expect(state()).toBe('playing');
    hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(4600);
    expect(state()).toBe('done');
  });

  it.each([
    ['printing', () => window.dispatchEvent(new Event('beforeprint'))],
    ['reduced motion switched on', () => setMedia(PINNED_QUERY, false)],
    ['the print media', () => setMedia('print', true)],
    ['the md breakpoint crossed', () => setMedia(WIDE_QUERY, false)],
  ])('is done on %s', (_, happen) => {
    const { stage, server, state } = start();
    expect(state()).toBe('waiting');
    happen();
    expect(state()).toBe('done');
    expect(stage.innerHTML).toBe(server);
  });

  it('holds the moment a seek asks for', () => {
    const { stage, state, scroll, date } = start();
    stage.dispatchEvent(new CustomEvent('case-study:seek', { detail: 0 }));
    expect(state()).toBe('playing');
    expect(date()).toBe(dayLabel(study.freeze_date));
    stage.dispatchEvent(new CustomEvent('case-study:seek', { detail: 3800 }));
    expect(date()).toBe(dayLabel(study.matches.last_date!));
    passAll();
    scroll();
    vi.advanceTimersByTime(60_000);
    expect(state()).toBe('playing');
  });

  it('plays again from the start, even on a board never rewound', () => {
    boardTop = 300;
    const { stage, server, state, on } = start();
    stage.querySelector<HTMLButtonElement>('[data-part="replay"]')!.click();
    expect(state()).toBe('playing');
    // The button stays while it replays.
    expect(on('[data-part="replay"]')).toHaveLength(0);
    vi.advanceTimersByTime(4600);
    expect(state()).toBe('done');
    expect(stage.innerHTML).toBe(server);
  });

  it('does not rewind once the motion features have failed', () => {
    boardTop = 300;
    const { state, scroll } = start();
    document.documentElement.classList.add('no-motion');
    boardTop = 1000;
    scroll();
    expect(state()).toBe('finished');
  });

  it('cleans up after itself', () => {
    const { stage, server } = start();
    stop();
    expect(FakeAnimation.live.size).toBe(0);
    expect(stage.innerHTML).toBe(server);
    expect(stage.dataset.revealState).toBeUndefined();
  });

  it('is loaded only where the board is pinned', async () => {
    const mount = async () => {
      const view = render(
        <div data-part="stage">
          <SeasonBoard study={study} />
        </div>,
      );
      await vi.dynamicImportSettled();
      const state =
        view.container.querySelector<HTMLElement>('[data-part="stage"]')!.dataset.revealState;
      view.unmount();
      return state;
    };
    expect(await mount()).toBeDefined();
    media[PINNED_QUERY]!.matches = false;
    expect(await mount()).toBeUndefined();
    media[PINNED_QUERY]!.matches = true;
    document.documentElement.classList.add('no-motion');
    expect(await mount()).toBeUndefined();
  });
});
