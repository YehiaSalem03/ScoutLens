import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TourStop } from './stops';

const stops: TourStop[] = [
  { id: 'pitch', href: '/', names: ['Harry Kane'] },
  { id: 'player', href: '/players/8?comp=2%2F27', names: ['Kane'], fromRanking: true },
];
const KEY = 'scoutlens-tour';

/** A fresh module is what a reload leaves. */
async function reload() {
  vi.resetModules();
  return import('./tour-store');
}
const saved = () => JSON.parse(window.sessionStorage.getItem(KEY) ?? 'null') as unknown;

beforeEach(() => window.sessionStorage.clear());

describe('tour store', () => {
  it('starts, moves within the stops and forgets on close', async () => {
    const store = await reload();
    store.startTour([]);
    expect(store.getTour()).toBeNull();
    store.startTour(stops);
    store.goTo(1);
    store.goTo(2);
    store.goTo(-1);
    expect(store.getTour()?.index).toBe(1);
    expect(saved()).toEqual({ stops, index: 1 });
    store.closeTour();
    expect(store.getTour()).toBeNull();
    expect(saved()).toBeNull();
  });

  it('carries on after a reload only on the page of its stop', async () => {
    (await reload()).startTour(stops);
    const same = await reload();
    same.resumeTour('/');
    expect(same.getTour()?.index).toBe(0);

    const elsewhere = await reload();
    elsewhere.resumeTour('/teams');
    expect(elsewhere.getTour()).toBeNull();
    expect(saved()).toBeNull();
  });

  it.each([
    'not json',
    '{"index":0}',
    '{"stops":[],"index":0}',
    JSON.stringify({ stops, index: 5 }),
    JSON.stringify({ stops: [{ id: 'pitch', href: '//evil.example', names: [] }], index: 0 }),
    JSON.stringify({ stops: [{ id: 'other', href: '/', names: [] }], index: 0 }),
  ])('ignores a stored value it cannot trust: %s', async (value) => {
    window.sessionStorage.setItem(KEY, value);
    const store = await reload();
    store.resumeTour('/');
    expect(store.getTour()).toBeNull();
  });

  it('reads the path of a link', async () => {
    const { stopPath } = await reload();
    expect(stopPath(stops[1]!)).toBe('/players/8');
    expect(stopPath(stops[0]!)).toBe('/');
  });

  it('starts from Home only while Home is there', async () => {
    const store = await reload();
    expect(store.startFromHome()).toBe(false);
    const start = vi.fn();
    const off = store.registerHomeStarter(start);
    expect(store.startFromHome()).toBe(true);
    expect(start).toHaveBeenCalledOnce();
    off();
    expect(store.startFromHome()).toBe(false);
  });
});
