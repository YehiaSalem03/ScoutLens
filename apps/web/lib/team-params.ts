/**
 * URL state of the team screens, parsed the same way on the server shell and for links built in
 * client components. Plain functions rather than nuqs: tab and window change by navigation (a
 * link), because each tab is a different server-rendered section and the URL must reproduce it.
 */
import { TEAM_WINDOWS, type TeamWindow } from './api';

export const TEAM_TABS = ['overview', 'insights', 'whatif', 'investigate'] as const;
export type TeamTab = (typeof TEAM_TABS)[number];

export const DEFAULT_TAB: TeamTab = 'overview';
/** The API's own default window, so an absent `window` means what the API means by it. */
export const DEFAULT_WINDOW: TeamWindow = 'last_5';

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export function parseTab(value: string | string[] | undefined): TeamTab {
  const v = first(value);
  return (TEAM_TABS as readonly string[]).includes(v ?? '') ? (v as TeamTab) : DEFAULT_TAB;
}

export function parseWindow(value: string | string[] | undefined): TeamWindow {
  const v = first(value);
  return (TEAM_WINDOWS as readonly string[]).includes(v ?? '') ? (v as TeamWindow) : DEFAULT_WINDOW;
}

export function parseComp(value: string | string[] | undefined): string | undefined {
  const v = first(value);
  return v ? v : undefined;
}

/** A team page link; defaults are left out so the canonical URL stays short. */
export function teamHref(
  teamId: number,
  opts: { comp?: string; tab?: TeamTab; window?: TeamWindow; hash?: string },
): string {
  const q = new URLSearchParams();
  if (opts.comp) q.set('comp', opts.comp);
  if (opts.tab && opts.tab !== DEFAULT_TAB) q.set('tab', opts.tab);
  if (opts.window && opts.window !== DEFAULT_WINDOW) q.set('window', opts.window);
  const qs = q.toString();
  return `/teams/${teamId}${qs ? `?${qs}` : ''}${opts.hash ? `#${opts.hash}` : ''}`;
}

/** The Home search pre-filtered to a position group (and competition-season when known). */
export function searchHref(opts: { pos: string; comp?: string }): string {
  const q = new URLSearchParams({ pos: opts.pos });
  if (opts.comp) q.set('comp', opts.comp);
  return `/?${q.toString()}`;
}

/** The tab that shows each team card, so "See evidence" can link across tabs. */
export const CARD_TAB: Record<string, TeamTab> = {
  points_left: 'overview',
  hero_kpis: 'overview',
  gd_bridge: 'overview',
  xpts_by_match: 'overview',
  weak_positions: 'insights',
  team_style: 'insights',
  team_pressing: 'insights',
  set_pieces: 'insights',
  actions: 'insights',
};
