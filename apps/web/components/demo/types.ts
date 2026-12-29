/** The demo's plain data: built on the server, sent to the browser and kept in the session. */
export const DEMO_ROUTES = ['scout', 'analyst', 'fan'] as const;
export type DemoRoute = (typeof DEMO_ROUTES)[number];

export type DemoFacts = Record<string, string | number>;

export interface DemoStop {
  id: string;
  href: string;
  /** The `data-demo` value of what the stop is about. */
  target: string;
  act:
    | 'read'
    | 'press'
    | 'guess'
    | 'shortlist'
    | 'pick'
    | 'mark'
    | 'plan'
    | 'met'
    | 'vote'
    | 'quick'
    | 'spell'
    | 'ask'
    | 'finish';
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
  /** The two teams of one match, the home side standing where the pick does. */
  teams?: Record<DuelSide, DuelTeam>;
  /** The rows of the two teams' figures, when not the usual ones. */
  rows?: readonly TeamFigure[];
  /** What to light once the guess is in: where the page then shows the answer. */
  reveals?: string;
  /** A guess asked for outright; a stop without one asks for the move's xG once it has played. */
  slider?: GuessRange;
  optional?: boolean;
  /** What the card says once it is done is the point of it, so a phone keeps the words up. */
  tells?: boolean;
}

export interface GuessRange {
  min: number;
  max: number;
  start: number;
  answer: number;
}

/** One team's figures over a match, in the order they are shown. */
export const TEAM_FIGURES = [
  'possession',
  'passes',
  'shots',
  'xg',
  'big',
  'corners',
  'passPct',
  'defensive',
] as const;
export type TeamFigure = (typeof TEAM_FIGURES)[number];

export interface DuelTeam {
  name: string;
  figures: Record<TeamFigure, number>;
  /** Red cards: a side with ten men is part of the story. */
  reds: number;
}

/** The three of a choice, by the letters a result's link uses. */
export const CHOICES = ['A', 'B', 'C'] as const;
export type ChoiceKey = (typeof CHOICES)[number];

/** The figures of the man to mark, in the order they are shown. */
export const MARK_FIGURES = ['goals', 'chances', 'threat', 'balls', 'speed', 'share'] as const;
export type MarkFigure = (typeof MARK_FIGURES)[number];

export interface DemoMark {
  key: ChoiceKey;
  playerId: number;
  name: string;
  figures: Record<MarkFigure, number>;
  /** What only he does for his side, when the data shows it: the cost of taking him away. */
  claim?: { kind: 'scorer' | 'creator' | 'winner'; value: number; of?: number };
}

export const PLANS = ['press', 'backs', 'corners'] as const;
export type PlanId = (typeof PLANS)[number];

export interface DemoPlan {
  key: ChoiceKey;
  id: PlanId;
  facts: DemoFacts;
  /** The one whose evidence is strongest, which is said once all three are turned over. */
  strongest?: boolean;
}

/** One of the four strikers, face down until the visitor has said who was quickest. */
export interface DemoStriker {
  key: ChoiceKey | 'D';
  playerId: number;
  name: string;
  percentile: number;
  /** How many runs with the ball the figure rests on. */
  runs: number;
}

/** Five matches of a season, or the few left at its end. */
export interface DemoSpell {
  from: number;
  to: number;
  points: number;
  conceded: number;
}

export interface DemoRun {
  spells: DemoSpell[];
  /** The spells on offer, by their first match, with the months each was played in. */
  choices: { from: number; months: string }[];
  /** The one that turned the season, by its first match. */
  best: number;
}

/** The two sides of the fan's argument; a result's link names them by these letters. */
export const SIDES = [
  { key: 'A', id: 'skill' },
  { key: 'B', id: 'luck' },
] as const;
export type SideId = (typeof SIDES)[number]['id'];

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
  marks?: DemoMark[];
  plans?: DemoPlan[];
  strikers?: DemoStriker[];
  run?: DemoRun;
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
