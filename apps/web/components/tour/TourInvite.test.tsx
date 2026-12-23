import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { finishSplash } from '@/components/brand/splash';
import { strings } from '@/lib/strings';
import type { TourStop } from './stops';
import { TourInvite } from './TourInvite';
import * as store from './tour-store';

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
const notifyInfo = vi.hoisted(() => vi.fn());
vi.mock('@/components/layout/toasts', () => ({ notifyInfo }));

const stops: TourStop[] = [
  { id: 'pitch', href: '/', names: ['Harry Kane'] },
  { id: 'case', href: '/case-studies/x', names: [] },
];
const NAME = 'Take the 60-second tour';
const html = () => document.documentElement.classList;
const at = (url: string) => window.history.replaceState(null, '', url);

beforeEach(() => {
  at('/');
  html().add('splash-skip');
  notifyInfo.mockReset();
});
afterEach(() => {
  store.closeTour();
  html().remove('splash-skip', 'splash-done');
  vi.restoreAllMocks();
});

describe('TourInvite', () => {
  it('starts the tour from its button and never by itself', async () => {
    const user = userEvent.setup();
    render(<TourInvite stops={stops} />);
    expect(store.getTour()).toBeNull();
    await user.click(screen.getByRole('button', { name: NAME }));
    expect(store.getTour()).toEqual({ stops, index: 0 });
  });

  it('starts from ?tour=1 once, after the splash, keeping the other parameters', async () => {
    html().remove('splash-skip');
    at('/?tour=1&minMinutes=0');
    const start = vi.spyOn(store, 'startTour');
    render(
      <StrictMode>
        <TourInvite stops={stops} />
      </StrictMode>,
    );
    await act(() => new Promise((r) => setTimeout(r, 20)));
    expect(store.getTour()).toBeNull();
    act(() => finishSplash());
    await waitFor(() => expect(store.getTour()).not.toBeNull());
    expect(start).toHaveBeenCalledOnce();
    expect(window.location.search).toBe('?minMinutes=0');
  });

  it('starts when the parameter appears while Home is already there', async () => {
    const view = render(<TourInvite stops={stops} />);
    at('/?tour=1');
    view.rerender(<TourInvite stops={stops} />);
    await waitFor(() => expect(store.getTour()).not.toBeNull());
    expect(window.location.search).toBe('');
  });

  it('says why the link did nothing when there are no stops', async () => {
    at('/?tour=1');
    render(<TourInvite stops={[]} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    await waitFor(() => expect(notifyInfo).toHaveBeenCalledWith(strings.tour.cannotStart));
    expect(window.location.search).toBe('');
    expect(store.getTour()).toBeNull();
  });
});
