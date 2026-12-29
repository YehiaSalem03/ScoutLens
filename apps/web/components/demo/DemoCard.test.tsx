import { CHAT_PAGE_STARTERS } from '@scoutlens/shared';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PLAYERS } from '@/lib/demo/cast';
import { AFTERWARDS } from '@/lib/demo/real-life';
import { demoStrings as S } from '@/lib/strings-demo';
import { DemoCard, STALL_MS } from './DemoCard';
import { callBetter, goTo, pickPlayer, setGuess } from './demo-actions';
import { closeDemo, getDemo, startDemo, useDemo } from './demo-store';
import { FLIGHT_MS } from './GhostCursor';
import type { DemoCandidate, DemoScript, DemoStop } from './types';
import { IDLE_MS } from './useStop';

const chat = vi.hoisted(() => ({ postChat: vi.fn() }));
vi.mock('@/lib/api', async (original) => ({ ...(await original()), ...chat }));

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

/** The made-up pick: two players and the one stop that follows each. */
const candidate = (key: 'A' | 'B', name: string): DemoCandidate => ({
  key,
  playerId: key === 'A' ? PLAYERS.gueye : PLAYERS.kirchhoff,
  name,
  team: `${name} Town`,
  figures: [{ label: 'Rating', value: key === 'A' ? '71' : '72' }],
  verdict: { likes: `${name} likes.`, warns: `${name} warns.`, sure: `${name} sure.` },
  stops: [
    {
      id: 'finish',
      href: '/players/1',
      target: 'player',
      act: 'finish',
      seconds: 35,
      facts: { pick: name },
    },
  ],
});
const picking: DemoScript = {
  route: 'scout',
  candidates: [candidate('A', 'Ann'), candidate('B', 'Bea')],
  stops: [
    { id: 'pick', href: '/players/1', target: 'blind-pick', act: 'pick', seconds: 40, facts },
    ...candidate('A', 'Ann').stops,
  ] satisfies DemoStop[],
};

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
    expect(label()).toBe(S.press);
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

describe('the xG guess', () => {
  const guessing: DemoScript = {
    route: 'scout',
    stops: [{ ...script.stops[1]!, act: 'guess' }, script.stops[2]!],
  };
  const hidden = () => document.documentElement.hasAttribute('data-demo-hide-xg');

  it('is asked once the move has played, and the xG is hidden until then', async () => {
    nav.path = '/matches/5/replay';
    act(() => startDemo(guessing));
    render(<Page />);
    expect(hidden()).toBe(true);
    expect(within(card()).queryByRole('slider')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    document.querySelector('[data-demo="moment"]')!.setAttribute('data-demo-done', '');
    const slider = await within(card()).findByRole('slider', { name: new RegExp(S.guess.label) });
    fireEvent.change(slider, { target: { value: '30' } });
    fireEvent.keyDown(slider, { key: 'ArrowRight' });
    expect(getDemo()?.index).toBe(0);

    fireEvent.click(button(S.guess.lock));
    expect(getDemo()?.guess).toBe(30);
    expect(hidden()).toBe(false);
    expect(within(card()).getByTestId('guess-result')).toHaveTextContent(
      S.guess.verdict(30, 8, 'Scorer'),
    );
    expect(button(S.next)).toBeInTheDocument();
    document.querySelector('[data-demo="moment"]')!.removeAttribute('data-demo-done');
  });
});

describe('the blind pick and full time', () => {
  it('names nobody until a card is picked, and will not go on without one', async () => {
    const user = userEvent.setup();
    act(() => startDemo(picking));
    render(<Page />);
    expect(card()).toHaveClass('demo-stage');
    expect(within(card()).queryByRole('button', { name: S.next })).not.toBeInTheDocument();
    expect(card()).not.toHaveTextContent('Ann');
    expect(card()).not.toHaveTextContent('Town');
    fireEvent.keyDown(button(S.close), { key: 'ArrowRight' });
    expect(getDemo()?.index).toBe(0);

    expect(button(S.pick.choose('A'))).toHaveFocus();
    await user.click(button(S.pick.choose('B')));
    expect(getDemo()?.pick).toBe('B');
    expect(card()).toHaveTextContent('Bea Town');
    expect(card()).toHaveTextContent('Ann warns.');
    // The stops after the pick are about the player picked.
    expect(getDemo()?.script.stops[1]?.facts['pick']).toBe('Bea');
    await user.click(button(S.next));
    expect(getDemo()?.index).toBe(1);
  });

  const gueye = AFTERWARDS[PLAYERS.gueye]!;
  const kirchhoff = AFTERWARDS[PLAYERS.kirchhoff]!;
  /** The story in front; the others only keep its place. */
  const panel = () => within(card()).getByRole('tabpanel');
  const story = (key: 'A' | 'B') => within(panel()).getByTestId(`story-${key}`);
  const tab = (name: RegExp) => within(card()).getByRole('tab', { name });

  it('ends on what happened, the result card and the ways out', () => {
    act(() => startDemo(picking));
    act(() => pickPlayer('A'));
    act(() => setGuess(12));
    act(() => goTo(1));
    render(<Page />);
    expect(story('A')).toHaveTextContent(gueye.verdict);
    expect(story('A')).toHaveTextContent(gueye.text);
    expect(story('A')).toHaveTextContent(S.full.notOurs);
    for (const { url } of gueye.sources)
      expect(story('A').querySelector(`a[href="${url}"]`)).not.toBeNull();
    expect(within(card()).getByRole('img')).toHaveAttribute(
      'src',
      '/demo/card?route=scout&pick=A&guess=12',
    );
    expect(within(card()).getByRole('link', { name: S.full.save })).toHaveAttribute('download');
    expect(within(card()).getByRole('link', { name: S.full.portfolio })).toBeInTheDocument();
    // No public address, so nothing to post.
    expect(within(card()).queryByRole('link', { name: S.full.linkedIn })).not.toBeInTheDocument();
    expect(card()).toHaveTextContent(S.full.builtBy);
    expect(card()).not.toHaveTextContent(S.timeLeft(35));
    fireEvent.click(button(S.full.explore));
    expect(getDemo()).toBeNull();
  });

  it('turns full time to another of the three, card and links with it', async () => {
    const user = userEvent.setup();
    act(() => startDemo(picking));
    act(() => pickPlayer('A'));
    act(() => goTo(1));
    render(<Page />);
    expect(tab(/Ann/)).toHaveAccessibleName(new RegExp(`^Ann ?, ?${S.full.yourPickTag}$`));
    expect(tab(/Ann/)).toHaveAttribute('aria-selected', 'true');
    expect(story('A')).toHaveTextContent(S.full.youAgreed);
    expect(story('A')).toHaveTextContent('Ann sure.');

    await user.click(tab(/Bea/));
    expect(tab(/Bea/)).toHaveAttribute('aria-selected', 'true');
    expect(card()).toHaveAccessibleDescription('If you had signed Bea.');
    expect(story('B')).toHaveTextContent(kirchhoff.verdict);
    expect(story('B')).toHaveTextContent('Bea warns.');
    expect(within(card()).getByRole('img')).toHaveAttribute('src', '/demo/card?route=scout&pick=B');
    const write = within(card()).getByRole('link', { name: S.full.whatsapp });
    expect(write.getAttribute('href')).toMatch(/^https:\/\/wa\.me\/\d+\?text=.*Scout/);

    // The arrows turn the switch and leave the stop where it is.
    await user.keyboard('{ArrowRight}');
    expect(tab(/Ann/)).toHaveFocus();
    expect(tab(/Ann/)).toHaveAttribute('aria-selected', 'true');
    expect(card()).toHaveAccessibleDescription('You signed Ann.');
    expect(getDemo()?.index).toBe(1);
  });

  it('draws no ring on the page’s heading when a pointer closed it', async () => {
    const user = userEvent.setup();
    open();
    await user.click(button(S.close));
    const heading = screen.getByRole('heading', { name: 'Page' });
    expect(heading).toHaveFocus();
    expect(heading).toHaveAttribute('data-demo-quiet');
    act(() => heading.blur());

    open();
    await user.keyboard('{Escape}');
    expect(heading).not.toHaveAttribute('data-demo-quiet');
  });

  it('goes back to the question for another job', () => {
    act(() => startDemo(picking));
    act(() => pickPlayer('A'));
    act(() => goTo(1));
    render(<Page />);
    fireEvent.click(button(S.full.another));
    expect(getDemo()).toBeNull();
    expect(nav.push).toHaveBeenLastCalledWith('/?ask=1');
  });
});

describe('the day they met', () => {
  const figures = {
    rating: 7,
    defensive: 6,
    headers: 2,
    passPct: 81,
    progressive: 3,
    counterpressures: 4,
  };
  const met: DemoScript = {
    route: 'scout',
    stops: [
      {
        id: 'met',
        href: '/players/1',
        target: 'head-to-head',
        act: 'met',
        seconds: 35,
        facts: { ...facts, date: '5 September 2015', home: 'Town', away: 'City' },
        duel: {
          pick: { name: 'Ned Newman', team: 'City', minutes: 63, figures },
          target: {
            name: 'Holder',
            team: 'Town',
            minutes: 98,
            figures: { ...figures, rating: 6.5 },
          },
        },
      },
      script.stops[0]!,
    ],
  };
  const rows = () => within(card()).getAllByTestId('duel-row');

  it('asks who had the better game, then shows the figures and the verdict', async () => {
    const user = userEvent.setup();
    act(() => startDemo(met));
    render(<Page />);
    expect(card()).toHaveClass('demo-stage');
    expect(within(card()).queryByRole('button', { name: S.next })).not.toBeInTheDocument();
    expect(card()).not.toHaveTextContent('7.00');
    fireEvent.keyDown(button(S.close), { key: 'ArrowRight' });
    expect(getDemo()?.index).toBe(0);

    const [picked, other] = within(within(card()).getByRole('group')).getAllByRole('button');
    expect(picked).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(getDemo()?.better).toBe('pick');
    expect(picked).toHaveAttribute('aria-pressed', 'true');
    expect(rows()).toHaveLength(6);
    expect(rows()[0]).toHaveAccessibleName('Match rating: Ned Newman 7.00, Holder 6.50');
    expect(rows()[3]).toHaveAccessibleName('Pass accuracy: Ned Newman 81%, Holder 81%');
    expect(card()).toHaveTextContent(S.met.verdict(true, 'Ned Newman', '7.00', '6.50'));
    expect(card()).toHaveTextContent(S.met.longer('Holder', 98, 63));
    expect(card()).toHaveTextContent(S.stop({ id: 'met', facts }).explore!);
    expect(button(S.lookAround)).toBeInTheDocument();

    // The first answer stands.
    await user.click(other!);
    expect(getDemo()?.better).toBe('pick');
    await user.click(button(S.next));
    expect(getDemo()?.index).toBe(1);
  });

  it('says when the ratings are level', () => {
    const level = structuredClone(met);
    level.stops[0]!.duel!.target.figures.rating = 7.001;
    act(() => startDemo(level));
    act(() => callBetter('target'));
    render(<Page />);
    expect(card()).toHaveTextContent(S.met.level('7.00'));
  });
});

describe('the analyst’s choices', () => {
  const figures = { goals: 9, chances: 30, threat: 4.2, balls: 80, speed: 70, share: 40 };
  const analysing: DemoScript = {
    route: 'analyst',
    stops: [
      { id: 'mark', href: '/', target: 'mark', act: 'mark', seconds: 45, facts: {} },
      { id: 'plan', href: '/', target: 'plan', act: 'plan', seconds: 45, facts: {} },
      { id: 'ask', href: '/', target: 'ask', act: 'ask', seconds: 30, facts: { teamId: 1 } },
    ],
    marks: [
      { key: 'A', playerId: 1, name: 'Ann', figures, claim: { kind: 'creator', value: 7 } },
      { key: 'B', playerId: 2, name: 'Bea', figures: { ...figures, goals: 3 } },
    ],
    plans: [
      { key: 'A', id: 'press', facts: { of: 20, tilt: 17, directness: 2, pressing: 14 } },
      {
        key: 'C',
        id: 'corners',
        strongest: true,
        facts: { of: 20, rank: 19, lo: 11, hi: 20, shots: 80, goals: 6, faced: 200 },
      },
    ],
  };
  const next = () => within(card()).queryByRole('button', { name: S.next });

  it('waits for a man to be marked, then lays the two side by side', async () => {
    const user = userEvent.setup();
    act(() => startDemo(analysing));
    render(<Page />);
    expect(next()).not.toBeInTheDocument();
    expect(card()).not.toHaveTextContent('4.2');
    await user.click(within(card()).getByRole('button', { name: /Ann/ }));
    expect(getDemo()?.mark).toBe('A');
    expect(within(card()).getAllByTestId('mark-row')[0]).toHaveAccessibleName(/Ann 9, Bea 3/);
    // There is no wrong answer, so it can be changed.
    await user.click(within(card()).getByRole('button', { name: /Bea/ }));
    expect(getDemo()?.mark).toBe('B');
    await waitFor(() => expect(next()).toBeInTheDocument());
  });

  it('turns all the plans over on a choice, and names the strongest', async () => {
    const user = userEvent.setup();
    act(() => startDemo({ ...analysing, stops: analysing.stops.slice(1) }));
    render(<Page />);
    expect(card()).not.toHaveTextContent(S.plan.strongest);
    await user.click(button(S.plan.choose(S.plans.press.short, S.plans.press.title)));
    expect(getDemo()?.plan).toBe('A');
    expect(within(card()).getByTestId('plan-C')).toHaveTextContent(S.plan.strongest);
    expect(within(card()).getByTestId('plan-A')).toHaveTextContent(S.plan.yours);
    expect(next()).toBeInTheDocument();
  });

  it('asks Scout Desk only once the question is pressed', async () => {
    const user = userEvent.setup();
    chat.postChat.mockResolvedValue({ text: 'At the back.', insight_source: 'computed' });
    act(() => startDemo({ ...analysing, stops: analysing.stops.slice(2) }));
    render(<Page />);
    expect(chat.postChat).not.toHaveBeenCalled();
    await user.click(button(CHAT_PAGE_STARTERS.team[1]));
    expect(await within(card()).findByTestId('demo-answer')).toHaveTextContent('At the back.');
    expect(chat.postChat).toHaveBeenCalledWith(
      [{ role: 'user', content: CHAT_PAGE_STARTERS.team[1] }],
      { view: 'team', id: 1 },
      'opposition',
    );
  });
});

describe('looking around', () => {
  const pill = () => screen.getByRole('region', { name: S.pill.name });

  it('is offered once the stop is done, folds to a pill and comes back to its page', async () => {
    const user = userEvent.setup();
    const view = atPlay();
    expect(screen.queryByRole('button', { name: S.lookAround })).not.toBeInTheDocument();
    fireEvent.click(button(S.back));
    view.again();
    expect(card()).toHaveTextContent(S.stop({ id: 'target', facts }).explore!);
    window.history.replaceState(null, '', '/players/1');

    await user.click(button(S.lookAround));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.querySelector('.demo-dim')).toBeNull();
    expect(mark()).toBeUndefined();
    expect(pill()).toHaveTextContent(S.progress(1, script.stops.length));

    // Any page will do, and the demo stays.
    window.history.replaceState(null, '', '/teams');
    nav.path = '/teams';
    view.again();
    expect(getDemo()).toMatchObject({ folded: true, index: 0 });

    nav.push.mockClear();
    await user.click(within(pill()).getByRole('button', { name: new RegExp(S.pill.back) }));
    view.again();
    expect(nav.push).toHaveBeenCalledWith('/players/1');
    expect(card()).toHaveTextContent(S.stop({ id: 'target', facts }).title);
    expect(getDemo()?.back).toBeUndefined();
  });

  it('can be closed from the pill', async () => {
    const user = userEvent.setup();
    open();
    await user.click(button(S.lookAround));
    await user.click(within(pill()).getByRole('button', { name: S.close }));
    expect(getDemo()).toBeNull();
  });
});

describe('demo words', () => {
  const stops = ['target', 'move', 'pick', 'compare', 'desk', 'report', 'finish'].map((id) =>
    S.stop({ id, facts }),
  );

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
