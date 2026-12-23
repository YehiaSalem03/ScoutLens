import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tourStrings } from '@/lib/strings-tour';
import type { TourStop } from './stops';
import { TourCard } from './TourCard';
import { closeTour, getTour, startTour, useTour } from './tour-store';

const nav = vi.hoisted(() => ({ path: '/', push: vi.fn(), prefetch: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: nav.push, prefetch: nav.prefetch }),
  usePathname: () => nav.path,
}));

const stops: TourStop[] = [
  { id: 'pitch', href: '/', names: ['Harry Kane'] },
  { id: 'player', href: '/players/8?comp=2%2F27', names: ['Kane'], fromRanking: true },
  { id: 'compare', href: '/compare?ids=8,9&comp=2%2F27', names: ['Kane', 'Vardy'] },
  { id: 'case', href: '/case-studies/x', names: [] },
];

function Page({ missing }: { missing?: string }) {
  const tour = useTour();
  return (
    <>
      {tour && <TourCard tour={tour} />}
      <div id="content">
        <h1>Page</h1>
        {stops
          .filter((s) => s.id !== missing)
          .map((s) => (
            <div key={s.id} data-tour={s.id} />
          ))}
        <a href="/x">A link on the page</a>
      </div>
    </>
  );
}

const card = () => screen.getByRole('dialog');
const button = (name: string) => within(card()).getByRole('button', { name });
const mark = () => document.querySelector('[data-tour-here]')?.getAttribute('data-tour');

function open(list: TourStop[] = stops, missing?: string) {
  act(() => startTour(list));
  return render(<Page {...(missing ? { missing } : {})} />);
}

beforeEach(() => {
  nav.path = '/';
  // The router, as far as the card can tell: the path follows the push.
  nav.push.mockReset().mockImplementation((href: string) => {
    nav.path = href.split('?')[0]!;
  });
  nav.prefetch.mockReset();
  vi.stubGlobal('scrollTo', vi.fn());
  // jsdom lays nothing out, so nothing would count as on screen.
  vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
});
afterEach(() => {
  act(() => closeTour());
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('TourCard', () => {
  it('opens as a labelled dialog with focus on Next and no Back', () => {
    open();
    expect(screen.getByRole('dialog', { name: 'Every dot is a real shot' })).toBeInTheDocument();
    expect(card()).toHaveAccessibleDescription(tourStrings.stops.pitch.body('Harry Kane'));
    expect(within(card()).getByText('1 of 4')).toBeInTheDocument();
    expect(button('Next')).toHaveFocus();
    expect(within(card()).queryByRole('button', { name: 'Back' })).not.toBeInTheDocument();
    expect(within(card()).getByRole('status')).toHaveTextContent('');
    expect(mark()).toBe('pitch');
  });

  it('walks every stop, keeps focus and reads each one out', async () => {
    const user = userEvent.setup();
    open();
    expect(nav.prefetch).toHaveBeenCalledWith(stops[1]!.href);
    await user.click(button('Next'));
    expect(nav.push).toHaveBeenLastCalledWith(stops[1]!.href);
    expect(card()).toHaveAccessibleName('Good finishing, or good luck?');
    expect(button('Next')).toHaveFocus();
    expect(mark()).toBe('player');
    await waitFor(() =>
      expect(within(card()).getByRole('status')).toHaveTextContent(
        `2 of 4. Good finishing, or good luck?. ${tourStrings.stops.player.body('Kane')}`,
      ),
    );

    await user.click(button('Next'));
    expect(card()).toHaveAccessibleName('Two good players, one decision');
    await user.click(button('Next'));
    expect(card()).toHaveAccessibleName('Would it have worked?');
    // The case study is not outlined.
    expect(mark()).toBeUndefined();
    await user.click(button('Finish'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Page' })).toHaveFocus();
  });

  it('moves with the arrow keys and puts focus on Next when Back goes', async () => {
    const user = userEvent.setup();
    open();
    await user.keyboard('{ArrowLeft}');
    expect(nav.push).not.toHaveBeenCalled();
    await user.keyboard('{ArrowRight}');
    expect(getTour()?.index).toBe(1);
    await user.click(button('Back'));
    expect(getTour()?.index).toBe(0);
    expect(button('Next')).toHaveFocus();
    expect(mark()).toBe('pitch');
  });

  it('lets Tab leave for the page', async () => {
    const user = userEvent.setup();
    open();
    await user.tab();
    expect(screen.getByRole('link', { name: 'A link on the page' })).toHaveFocus();
  });

  it('closes on Escape and on the close button, leaving focus on the heading', async () => {
    const user = userEvent.setup();
    open();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Page' })).toHaveFocus();
    act(() => startTour(stops));
    await user.click(button('Close the tour'));
    expect(getTour()).toBeNull();
  });

  it('stays open on Escape while a goal card is open', async () => {
    const user = userEvent.setup();
    open();
    const goal = document.createElement('div');
    goal.setAttribute('role', 'group');
    goal.setAttribute('data-hero-mark', '');
    document.getElementById('content')!.append(goal);
    await user.keyboard('{Escape}');
    expect(getTour()).not.toBeNull();
    goal.remove();
  });

  it('stays open on Escape while a dialog is on top, even one not yet listening', async () => {
    const user = userEvent.setup();
    open();
    const above = document.createElement('div');
    above.setAttribute('data-scoutlens-modal', '');
    document.body.append(above);
    await user.keyboard('{Escape}');
    expect(getTour()).not.toBeNull();
    above.remove();
  });

  it('says the page is opening, then that it has not loaded, and still moves', () => {
    vi.useFakeTimers();
    nav.push.mockImplementation(() => undefined);
    open();
    fireEvent.click(button('Next'));
    expect(card()).toHaveAccessibleName('Opening the profile');
    expect(mark()).toBeUndefined();
    act(() => vi.advanceTimersByTime(8000));
    expect(within(card()).getByText(tourStrings.stalled)).toBeInTheDocument();
    fireEvent.click(button('Next'));
    fireEvent.click(button('Next'));
    expect(card()).toHaveAccessibleName('Opening the case study');
    act(() => vi.advanceTimersByTime(8000));
    expect(within(card()).getByText(tourStrings.stalledLast)).toBeInTheDocument();
    fireEvent.click(button('Finish'));
    expect(getTour()).toBeNull();
  });

  it('pushes again when Back is pressed before the next page has arrived', () => {
    nav.push.mockImplementation(() => undefined);
    open();
    fireEvent.click(button('Next'));
    fireEvent.click(button('Back'));
    expect(getTour()?.index).toBe(0);
    expect(card()).toHaveAccessibleName('Every dot is a real shot');
  });

  it('shows the words once a late element appears', async () => {
    open(stops, 'pitch');
    expect(card()).toHaveAccessibleName('Going back to the pitch');
    const late = document.createElement('div');
    late.setAttribute('data-tour', 'pitch');
    document.getElementById('content')!.append(late);
    await waitFor(() => expect(card()).toHaveAccessibleName('Every dot is a real shot'));
    late.remove();
  });

  it('follows Back and Forward, and ends on any other page', () => {
    const view = open();
    nav.path = '/compare';
    view.rerender(<Page />);
    expect(getTour()?.index).toBe(2);
    nav.path = '/teams';
    view.rerender(<Page />);
    expect(getTour()).toBeNull();
  });

  it('has its own words for a player who is not from the ranking', () => {
    open([stops[1]!, stops[3]!].map((s) => ({ ...s, fromRanking: false, href: '/' })));
    expect(card()).toHaveAccessibleName('Ranked against the right players');
  });

  it('has its own words for the headline', async () => {
    open([{ id: 'headline', href: '/', names: ['Leicester City'] }, stops[1]!]);
    const headline = document.createElement('div');
    headline.setAttribute('data-tour', 'headline');
    document.getElementById('content')!.append(headline);
    await waitFor(() => expect(card()).toHaveAccessibleName('Points are only half the story'));
    headline.remove();
  });
});
