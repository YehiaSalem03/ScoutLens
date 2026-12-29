import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { finishSplash } from '@/components/brand/splash';
import { strings } from '@/lib/strings';
import { demoStrings as S } from '@/lib/strings-demo';
import type { DemoScript } from './types';

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
const notifyInfo = vi.hoisted(() => vi.fn());
vi.mock('@/components/layout/toasts', () => ({ notifyInfo, notifyError: vi.fn() }));

const script: DemoScript = {
  route: 'scout',
  stops: [
    { id: 'target', href: '/players/1', target: 'player', act: 'read', seconds: 25, facts: {} },
  ],
};
const html = () => document.documentElement.classList;
const question = () => screen.queryByRole('dialog', { name: S.question.title });
const settle = () => act(() => new Promise((r) => setTimeout(r, 30)));

/** Loads the page at `url`: the store reads where the visit landed as it is first imported. */
async function visit(url: string) {
  window.history.replaceState(null, '', url);
  vi.resetModules();
  const { DemoInvite } = await import('./DemoInvite');
  const store = await import('./demo-store');
  const pitch = await import('@/components/home/hero/playback-store');
  const view = render(
    <StrictMode>
      <DemoInvite />
    </StrictMode>,
  );
  return {
    store,
    pitch,
    view,
    /** The live pitch's last mark, once the visit has set it playing. */
    land: async () => {
      await settle();
      act(() => pitch.seasonLanded());
    },
    again: () =>
      view.rerender(
        <StrictMode>
          <DemoInvite />
        </StrictMode>,
      ),
  };
}

/** What the script route answers, by route. */
function serve(scripts: readonly DemoScript[]) {
  const fetched = vi.fn(async (url: string) =>
    Response.json(scripts.find((s) => url.endsWith(s.route)) ?? null),
  );
  vi.stubGlobal('fetch', fetched);
  return fetched;
}

// Compiled once up front, so no test's wait is spent on it.
beforeAll(() => import('./DemoQuestion'));

beforeEach(() => {
  window.sessionStorage.clear();
  html().add('splash-skip');
  notifyInfo.mockReset();
  serve([script]);
});
afterEach(() => {
  Reflect.deleteProperty(navigator, 'webdriver');
  html().remove('splash-skip', 'splash-done');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('DemoInvite', () => {
  it('asks a fresh visit, after the splash, and offers only what can be built', async () => {
    html().remove('splash-skip');
    const fetched = serve([script]);
    const { pitch, land } = await visit('/');
    await settle();
    expect(fetched).not.toHaveBeenCalled();
    act(() => finishSplash());
    await settle();
    // The season plays fast, with nothing over it.
    expect(pitch.seasonSpeed()).toBe(3);
    expect(question()).not.toBeInTheDocument();
    await land();
    await waitFor(() => expect(question()).toBeInTheDocument());
    expect(screen.getByRole('button', { name: /^Scout/ })).toHaveFocus();
    expect(screen.queryByRole('button', { name: /^(Analyst|Fan)/ })).not.toBeInTheDocument();
  });

  it('stops waiting for a pitch that is slow or not there', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await visit('/');
    await act(() => vi.advanceTimersByTimeAsync(4000));
    expect(question()).not.toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(2500));
    await waitFor(() => expect(question()).toBeInTheDocument());
    vi.useRealTimers();
  });

  it('does not open over someone typing', async () => {
    const box = document.body.appendChild(document.createElement('input'));
    const { land } = await visit('/');
    await settle();
    box.focus();
    await land();
    await settle();
    expect(question()).not.toBeInTheDocument();
    box.remove();
  });

  it('closes on Escape and on the way out, playing the season again, and asks again', async () => {
    const user = userEvent.setup();
    const { store, pitch, land } = await visit('/');
    await land();
    await waitFor(() => expect(question()).toBeInTheDocument());
    await user.keyboard('{Escape}');
    expect(question()).not.toBeInTheDocument();
    // From the start, at the usual speed.
    const again = vi.fn();
    pitch.onSeasonLanded(again);
    expect(again).not.toHaveBeenCalled();
    expect(pitch.seasonSpeed()).toBe(1);
    await user.click(screen.getByRole('button', { name: strings.demo.start }));
    await waitFor(() => expect(question()).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: S.question.dismiss }));
    expect(question()).not.toBeInTheDocument();
    expect(store.getDemo()).toBeNull();
  });

  it('starts the chosen route', async () => {
    const user = userEvent.setup();
    const { store, land } = await visit('/');
    await land();
    await waitFor(() => expect(question()).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: /^Scout/ }));
    expect(store.getDemo()).toMatchObject({ script, index: 0 });
    expect(question()).not.toBeInTheDocument();
  });

  it.each(['/?q=kane', '/players/8'])('does not ask a visit that landed on %s', async (url) => {
    const fetched = serve([script]);
    await visit(url);
    await settle();
    expect(fetched).not.toHaveBeenCalled();
    expect(question()).not.toBeInTheDocument();
  });

  it('does not ask an automated browser, unless the address says to', async () => {
    Object.defineProperty(navigator, 'webdriver', { value: true, configurable: true });
    const { view } = await visit('/');
    await settle();
    expect(question()).not.toBeInTheDocument();
    view.unmount();

    await visit('/?ask=1&minMinutes=0');
    await waitFor(() => expect(question()).toBeInTheDocument());
    expect(window.location.search).toBe('?minMinutes=0');
  });

  it('asks when ?ask=1 appears while Home is already there', async () => {
    const { again } = await visit('/players/8');
    window.history.replaceState(null, '', '/?ask=1');
    again();
    await waitFor(() => expect(question()).toBeInTheDocument());
    expect(window.location.search).toBe('');
  });

  it('starts a route from ?demo= without asking', async () => {
    const { store } = await visit('/?demo=scout');
    await waitFor(() => expect(store.getDemo()).not.toBeNull());
    expect(window.location.search).toBe('');
    expect(question()).not.toBeInTheDocument();
  });

  it('says nothing on a visit with no routes, but answers a request', async () => {
    const user = userEvent.setup();
    serve([]);
    const { land } = await visit('/');
    await land();
    await settle();
    expect(question()).not.toBeInTheDocument();
    expect(notifyInfo).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: strings.demo.start }));
    await waitFor(() => expect(notifyInfo).toHaveBeenCalledWith(strings.demo.cannotStart));
  });
});
