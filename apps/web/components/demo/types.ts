/** The demo's plain data: built on the server, sent to the browser and kept in the session. */
export const DEMO_ROUTES = ['scout', 'analyst', 'fan'] as const;
export type DemoRoute = (typeof DEMO_ROUTES)[number];

export type DemoFacts = Record<string, string | number>;

export interface DemoStop {
  id: string;
  href: string;
  /** The `data-demo` value of what the stop is about. */
  target: string;
  act: 'read' | 'press' | 'guess' | 'shortlist' | 'pick' | 'met' | 'finish';
  /** The `data-demo` value of the button to press. */
  press?: string;
  /** What to press first while the target is not on screen, such as a tab. */
  open?: string;
  /** The path the press leads to, when it leaves the page. */
  lands?: string;
  /** What to point out on that page. */
  shows?: string;
  /** What the card must stay off, when that is only part of the target. */
  keep?: string;
  /** The buttons only change what is shown, so going back to the stop presses them again. */
  tabs?: boolean;
  seconds: number;
  facts: DemoFacts;
  /** The two the visitor judges between, on the stop about the day they met. */
  duel?: Record<DuelSide, Dueller>;
  optional?: boolean;
}

/** The one picked, and the man he is to replace. */
export type DuelSide = 'pick' | 'target';

/** The figures of one match, in the order they are shown. */
export const DUEL_FIGURES = [
  'rating',
  'defensive',
  'headers',
  'passPct',
  'progressive',
  'counterpressures',
] as const;
export type DuelFigure = (typeof DUEL_FIGURES)[number];

export interface Dueller {
  name: string;
  team: string;
  minutes: number;
  figures: Record<DuelFigure, number>;
}

export interface DemoCandidate {
  key: 'A' | 'B' | 'C';
  playerId: number;
  name: string;
  team: string;
  figures: { label: string; value: string }[];
  verdict: { likes: string; warns: string; sure: string };
  /** The stops after the pick, about this player. */
  stops: DemoStop[];
}

export interface DemoScript {
  route: DemoRoute;
  stops: DemoStop[];
  candidates?: DemoCandidate[];
  /** How much the data holds, for the opening card. */
  season?: { matches: number; players: number };
  /** The site's public address; without one nothing can be posted to another site. */
  site?: string;
}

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
