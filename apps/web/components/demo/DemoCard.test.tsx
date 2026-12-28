import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoStrings as S } from '@/lib/strings-demo';
import { DemoCard, IDLE_MS, STALL_MS } from './DemoCard';
import { closeDemo, getDemo, startDemo, useDemo } from './demo-store';
import { FLIGHT_MS } from './GhostCursor';
import type { DemoScript } from './types';

const nav = vi.hoisted(() => ({ path: '/', push: vi.fn(), prefetch: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: nav.push, prefetch: nav.prefetch }),
  usePathname: () => nav.path,
}));

const facts = {
  name: 'Holder',
  pick: 'Newman',
  similarity: 70,
  interceptions: 91,
  recoveries: 82,
  pool: '30 midfielders',
  winner: 'Holder',
  loser: 'Van Other',
  scorer: 'Scorer',
  seconds: 9,
  xg: 8,
};
const script: DemoScript = {
  route: 'scout',
  stops: [
    { id: 'target', href: '/players/1', target: 'player', act: 'read', seconds: 25, facts },
    {
      id: 'move',
      href: '/matches/5/replay?moment=2',
      target: 'moment',
      act: 'press',
      press: 'play-move',
      seconds: 50,
      facts,
    },
    {
      id: 'compare',
      href: '/players/1/similar',
      target: 'similar-2',
      act: 'press',
      press: 'compare-2',
      lands: '/compare',
      shows: 'compare',
      seconds: 30,
      facts,
    },
    {
      id: 'desk',
      href: '/players/2',
      target: 'ask',
      act: 'press',
      press: 'ask-weakest',
      open: 'overview-tab',
      seconds: 35,
      facts,
    },
  ],
};

const played = vi.fn();

/** Every stop's element at once; the card only takes the ones its stop names. */
function Page({ missing }: { missing?: string }) {
  const demo = useDemo();
  const [open, setOpen] = useState(false);
  const has = (name: string) => name !== missing;
  return (
    <>
      {demo && <DemoCard demo={demo} />}
      <div id="content">
        <h1>Page</h1>
        {has('player') && <div data-demo="player" />}
        <div data-demo="moment">
          <button type="button" data-demo="play-move" onClick={played}>
            Play
          </button>
        </div>
        <div data-demo="similar-2">
          <a
            href="/compare"
            data-demo="compare-2"
            onClick={(e) => {
              e.preventDefault();
              nav.path = '/compare';
            }}
          >
            Compare
          </a>
        </div>
        <div data-demo="compare" />
        <button type="button" data-demo="overview-tab" onClick={() => setOpen(true)}>
          Overview
        </button>
        {open && (
          <div data-demo="ask">
            <button type="button" data-demo="ask-weakest" onClick={played}>
              Weakest
            </button>
          </div>
        )}
        <a href="/x">A link on the page</a>
      </div>
    </>
  );
}

const card = () => screen.getByRole('dialog');
const button = (name: string) => within(card()).getByRole('button', { name });
const mark = () => document.querySelector('[data-demo-here]')?.getAttribute('data-demo');
const label = () => document.querySelector('.demo-label')?.textContent;
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

function open(missing?: string) {
  act(() => startDemo(script));
  const view = render(<Page {...(missing ? { missing } : {})} />);
  return { again: () => view.rerender(<Page {...(missing ? { missing } : {})} />) };
}

/** Opens the demo and reads on to the first stop with a button. */
function atPlay() {
  const view = open();
  fireEvent.click(button(S.next));
  view.again();
  return view;
}

/** The arrow keys move on whether or not a stop's button has been pressed. */
function onward(view: { again: () => void }) {
  fireEvent.keyDown(button(S.close), { key: 'ArrowRight' });
  view.again();
}

beforeEach(() => {
  nav.path = '/players/1';
  // The router, as far as the card can tell: the path follows the push.
  nav.push.mockReset().mockImplementation((href: string) => {
    nav.path = href.split('?')[0]!;
  });
  nav.prefetch.mockReset();
  played.mockReset();
  vi.stubGlobal('scrollTo', vi.fn());
  // jsdom lays nothing out, so nothing would count as on screen.
  vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
});
afterEach(() => {
  act(() => closeDemo());
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('DemoCard', () => {
  it('opens as a labelled dialog with focus on Next, the time left and no Back', () => {
    open();
    const words = S.stop(script.stops[0]!);
    expect(screen.getByRole('dialog', { name: words.title })).toBeInTheDocument();
    expect(card()).toHaveAccessibleDescription(words.body);
    expect(within(card()).getByText('1 of 4')).toBeInTheDocument();
    expect(within(card()).getByText(S.timeLeft(140))).toBeInTheDocument();
    expect(button(S.next)).toHaveFocus();
    expect(within(card()).queryByRole('button', { name: S.back })).not.toBeInTheDocument();
    expect(mark()).toBe('player');
    expect(nav.push).not.toHaveBeenCalled();
  });

  it('goes to the first stop when started from another page', () => {
    nav.path = '/';
    open();
    expect(nav.push).toHaveBeenCalledWith('/players/1');
    expect(getDemo()).not.toBeNull();
  });

  it('labels the button to press and counts the visitor’s own press', async () => {
    const user = userEvent.setup();
    atPlay();
    expect(button(S.doIt)).toHaveFocus();
    expect(label()).toBe('Play the move');
    expect(mark()).toBe('moment');

    await user.click(screen.getByRole('button', { name: 'Play' }));
    expect(button(S.next)).toBeInTheDocument();
    expect(label()).toBeUndefined();
    document.querySelector('[data-demo="moment"]')!.setAttribute('data-demo-done', '');
    await waitFor(() => expect(getDemo()?.done).toContain('move'));
    document.querySelector('[data-demo="moment"]')!.removeAttribute('data-demo-done');
  });

  it('presses it with the cursor when asked, once', async () => {
    vi.useFakeTimers();
    atPlay();
    fireEvent.click(button(S.doIt));
    expect(screen.getByTestId('demo-cursor')).toBeInTheDocument();
    await wait(FLIGHT_MS);
    expect(played).toHaveBeenCalledOnce();
    expect(screen.queryByTestId('demo-cursor')).not.toBeInTheDocument();
    await wait(IDLE_MS * 2);
    expect(played).toHaveBeenCalledOnce();
  });

  it('presses it after a wait, but not while the visitor is busy', async () => {
    vi.useFakeTimers();
    atPlay();
    await wait(IDLE_MS - 1000);
    fireEvent.keyDown(window, { key: 'a' });
    await wait(IDLE_MS - 1000);
    expect(screen.queryByTestId('demo-cursor')).not.toBeInTheDocument();

    screen.getByRole('link', { name: 'A link on the page' }).focus();
    await wait(IDLE_MS * 2);
    expect(played).not.toHaveBeenCalled();

    button(S.doIt).focus();
    await wait(IDLE_MS);
    await wait(FLIGHT_MS);
    expect(played).toHaveBeenCalledOnce();
  });

  it('stops the cursor when the visitor does something', async () => {
    vi.useFakeTimers();
    atPlay();
    fireEvent.click(button(S.doIt));
    fireEvent.wheel(window);
    await wait(FLIGHT_MS * 2);
    expect(played).not.toHaveBeenCalled();
    expect(button(S.doIt)).toBeInTheDocument();
  });

  it('stays through a button that leaves the page, and shows what it led to', () => {
    const view = atPlay();
    onward(view);
    expect(mark()).toBe('similar-2');
    fireEvent.click(screen.getByRole('link', { name: 'Compare' }));
    view.again();
    expect(getDemo()?.index).toBe(2);
    expect(getDemo()?.done).toContain('compare');
    expect(mark()).toBe('compare');
    expect(button(S.next)).toBeInTheDocument();
  });

  it('opens what hides the button first, then presses the button', async () => {
    vi.useFakeTimers();
    const view = atPlay();
    onward(view);
    onward(view);
    await wait(0);
    expect(getDemo()?.index).toBe(3);
    expect(label()).toBe(S.open);
    expect(mark()).toBe('overview-tab');
    fireEvent.click(button(S.doIt));
    await wait(FLIGHT_MS);
    await wait(FLIGHT_MS);
    expect(played).toHaveBeenCalledOnce();
    expect(mark()).toBe('ask');
    expect(button(S.finish)).toBeInTheDocument();
  });

  it('moves with the arrow keys and puts focus on Next when Back goes', async () => {
    const user = userEvent.setup();
    const view = open();
    await user.keyboard('{ArrowLeft}');
    expect(nav.push).not.toHaveBeenCalled();
    await user.keyboard('{ArrowRight}');
    view.again();
    expect(getDemo()?.index).toBe(1);
    await user.click(button(S.back));
    view.again();
    expect(getDemo()?.index).toBe(0);
    expect(button(S.next)).toHaveFocus();
  });

  it('closes on Escape and on the close button, leaving focus on the heading', async () => {
    const user = userEvent.setup();
    open();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Page' })).toHaveFocus();
    act(() => startDemo(script));
    await user.click(button(S.close));
    expect(getDemo()).toBeNull();
  });

  it('stays open on Escape while a dialog is on top, even one not yet listening', async () => {
    const user = userEvent.setup();
    open();
    const above = document.createElement('div');
    above.setAttribute('data-scoutlens-modal', '');
    document.body.append(above);
    await user.keyboard('{Escape}');
    expect(getDemo()).not.toBeNull();
    above.remove();
  });

  it('says the page is opening, then that it has not loaded, and offers the next stop', () => {
    vi.useFakeTimers();
    nav.push.mockImplementation(() => undefined);
    open();
    fireEvent.click(button(S.next));
    expect(card()).toHaveAccessibleName('Opening the match');
    act(() => vi.advanceTimersByTime(STALL_MS));
    expect(within(card()).getByText(S.stalled)).toBeInTheDocument();
    fireEvent.click(button(S.skipStalled));
    expect(getDemo()?.index).toBe(2);
  });

  it('follows Back and Forward, and ends on any other page', () => {
    const view = open();
    nav.path = '/compare';
    view.again();
    expect(getDemo()?.index).toBe(2);
    nav.path = '/teams';
    view.again();
    expect(getDemo()).toBeNull();
  });
});

describe('demo words', () => {
  const stops = ['target', 'move', 'compare', 'desk', 'report'].map((id) => S.stop({ id, facts }));

  it('keeps every stop to two sentences of 40 words', () => {
    for (const { body } of stops) {
      expect(body.split(/[.?!](?:\s|$)/).filter(Boolean).length).toBeLessThanOrEqual(2);
      expect(body.split(/\s+/).length).toBeLessThanOrEqual(40);
    }
  });

  it('names the time left in minutes until under one', () => {
    expect(S.timeLeft(165)).toBe('About 3 min left');
    expect(S.timeLeft(25)).toBe('Under a minute left');
  });
});
