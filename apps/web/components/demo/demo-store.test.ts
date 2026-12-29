import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DemoScript } from './types';

const script: DemoScript = {
  route: 'scout',
  stops: [
    {
      id: 'target',
      href: '/players/8?comp=2_27',
      target: 'player',
      act: 'read',
      seconds: 25,
      facts: {},
    },
    {
      id: 'compare',
      href: '/players/8/similar',
      target: 'similar-9',
      act: 'press',
      press: 'compare-9',
      lands: '/compare',
      seconds: 30,
      facts: {},
    },
  ],
};
const KEY = 'scoutlens-demo';

/** A fresh module is what a reload leaves. */
async function reload(url = '/') {
  window.history.replaceState(null, '', url);
  vi.resetModules();
  return { ...(await import('./demo-store')), ...(await import('./demo-actions')) };
}
const saved = () => JSON.parse(window.sessionStorage.getItem(KEY) ?? 'null') as unknown;

beforeEach(() => window.sessionStorage.clear());

describe('demo store', () => {
  it('takes the pick once, swapping in that player’s stops, and keeps the first guess', async () => {
    const store = await reload();
    const after = { ...script.stops[1]!, id: 'desk', facts: { pick: 'Bea' } };
    const picking: DemoScript = {
      ...script,
      candidates: ['A', 'B'].map((key) => ({
        key: key as 'A' | 'B',
        playerId: 1,
        name: key,
        team: 'Town',
        figures: [],
        verdict: { likes: '', warns: '', sure: '' },
        stops: key === 'B' ? [after] : [],
      })),
    };
    store.startDemo(picking);
    store.pickPlayer('B');
    store.pickPlayer('A');
    store.setGuess(20);
    store.setGuess(40);
    expect(store.getDemo()).toMatchObject({ pick: 'B', guess: 20 });
    expect(store.getDemo()?.script.stops).toEqual([script.stops[0], after]);
    expect(store.isScript(picking)).toBe(true);
    const elsewhere = { ...after, href: 'https://elsewhere.example' };
    expect(
      store.isScript({
        ...script,
        candidates: [{ ...picking.candidates![0]!, stops: [elsewhere] }],
      }),
    ).toBe(false);
  });

  it('starts, moves within the stops, marks them done and forgets on close', async () => {
    const store = await reload();
    store.startDemo({ route: 'scout', stops: [] });
    expect(store.getDemo()).toBeNull();
    store.startDemo(script);
    store.goTo(1);
    store.goTo(2);
    store.goTo(-1);
    store.markDone('compare');
    store.markDone('compare');
    expect(saved()).toEqual({ script, index: 1, done: ['compare'] });
    store.closeDemo();
    expect(store.getDemo()).toBeNull();
    expect(saved()).toBeNull();
  });

  it('carries on after a reload only on a page of its stop', async () => {
    const first = await reload();
    first.startDemo(script);
    first.goTo(1);
    for (const path of ['/players/8/similar', '/compare']) {
      const same = await reload();
      same.resumeDemo(path);
      expect(same.getDemo()?.index).toBe(1);
    }
    const elsewhere = await reload();
    elsewhere.resumeDemo('/teams');
    expect(elsewhere.getDemo()).toBeNull();
    expect(saved()).toBeNull();
  });

  it('carries on anywhere when it was put away to look around', async () => {
    const first = await reload();
    first.startDemo(script);
    first.updateDemo({ folded: true, back: '/players/8' });
    const elsewhere = await reload();
    elsewhere.resumeDemo('/teams');
    expect(elsewhere.getDemo()).toMatchObject({ folded: true, back: '/players/8', index: 0 });
  });

  const [stop] = script.stops;
  it.each([
    'not json',
    '{"index":0}',
    JSON.stringify({ script: { route: 'scout', stops: [] }, index: 0, done: [] }),
    JSON.stringify({ script, index: 5, done: [] }),
    JSON.stringify({ script: { ...script, route: 'other' }, index: 0, done: [] }),
    JSON.stringify({
      script: { route: 'scout', stops: [{ ...stop, href: '//evil.example' }] },
      index: 0,
      done: [],
    }),
    JSON.stringify({ script, index: 0, done: [], back: '//evil.example' }),
  ])('ignores a stored value it cannot trust: %s', async (value) => {
    window.sessionStorage.setItem(KEY, value);
    const store = await reload();
    store.resumeDemo('/players/8');
    expect(store.getDemo()).toBeNull();
  });

  it.each([
    ['/', true],
    ['/?utm_source=a&nosplash', true],
    ['/?q=kane', false],
    ['/?demo=scout', false],
    ['/players/8', false],
  ])('takes a load of %s as a fresh visit: %s, once', async (url, fresh) => {
    const store = await reload(url);
    // Where the visitor goes afterwards makes no difference.
    window.history.replaceState(null, '', '/');
    expect(store.takeFreshVisit()).toBe(fresh);
    expect(store.takeFreshVisit()).toBe(false);
  });

  it('asks from Home only while Home is there', async () => {
    const store = await reload();
    expect(store.startFromHome()).toBe(false);
    const ask = vi.fn();
    const off = store.registerHomeStarter(ask);
    expect(store.startFromHome()).toBe(true);
    expect(ask).toHaveBeenCalledOnce();
    off();
    expect(store.startFromHome()).toBe(false);
  });
});
