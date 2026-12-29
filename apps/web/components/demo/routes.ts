/**
 * The routes and the paths of their stops. Apart from types.ts, whose lists every page would
 * otherwise load with the store.
 */
import type { DemoStop } from './types';

export const DEMO_ROUTES = ['scout', 'analyst', 'fan'] as const;
export type DemoRoute = (typeof DEMO_ROUTES)[number];

export function isRoute(value: unknown): value is DemoRoute {
  return (DEMO_ROUTES as readonly unknown[]).includes(value);
}

/** A link without its query. */
export function pathOf(href: string): string {
  return href.split(/[?#]/)[0]!;
}

/** The pages a stop can be on: its own, and the one its button leads to. */
export function stopPaths(stop: Pick<DemoStop, 'href' | 'lands'>): string[] {
  return stop.lands ? [pathOf(stop.href), stop.lands] : [pathOf(stop.href)];
}
