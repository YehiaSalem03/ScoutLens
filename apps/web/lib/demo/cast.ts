/** Who and what the demo is about, by id in the data. Every figure is read from the API. */
export const COMP = '2_27';

export const PLAYERS = {
  kante: 3961,
  gueye: 3436,
  coquelin: 3437,
  kirchhoff: 13846,
  mahrez: 3814,
  vardy: 10960,
} as const;

/** The scout's blind pick, as players A, B and C. A result's link names them by these letters. */
export const CANDIDATES = [
  { key: 'A', playerId: PLAYERS.gueye },
  { key: 'B', playerId: PLAYERS.coquelin },
  { key: 'C', playerId: PLAYERS.kirchhoff },
] as const;

/** The match each of the three played against Kanté, and a goal scored while both were on. */
export const MEETINGS: Record<number, { match: number; goal: number }> = {
  [PLAYERS.gueye]: { match: 3754250, goal: 2793 },
  [PLAYERS.coquelin]: { match: 3754261, goal: 1804 },
  [PLAYERS.kirchhoff]: { match: 3754152, goal: 2320 },
};

/** How many events before that goal its replay starts: about twelve seconds of watching at 5x. */
export const RUN_UP = 50;

/** The shortlist's three filters, as Home's search takes them. */
export const SHORTLIST = {
  pos: 'DM_CM',
  minMinutes: 900,
  ageMax: 26,
  percentile: 80,
  metrics: ['interceptions', 'ball_recoveries'],
} as const;

/** The midfield rating a replacement is judged by: all three are read as holding midfielders. */
export const HOLDING = 'MID6';

export const LEICESTER = 22;

/** The three the analyst can mark, by the letters a result's link uses. */
export const MARKS = [
  { key: 'A', playerId: PLAYERS.vardy },
  { key: 'B', playerId: PLAYERS.mahrez },
  { key: 'C', playerId: PLAYERS.kante },
] as const;

/** The analyst's three plans, by the same letters. */
export const PLAN_KEYS = [
  { key: 'A', id: 'press' },
  { key: 'B', id: 'backs' },
  { key: 'C', id: 'corners' },
] as const;

/** Vardy and three more well-known strikers, for the fan to say who was quickest with the ball. */
export const STRIKERS = [
  { key: 'A', playerId: 3237, called: 'Agüero' },
  { key: 'B', playerId: 10955, called: 'Kane' },
  { key: 'C', playerId: PLAYERS.vardy, called: 'Vardy' },
  { key: 'D', playerId: 3538, called: 'Rooney' },
] as const;

/** The five-match spells the fan chooses between, by their first match. */
export const SPELLS = [16, 21, 26] as const;

/** Moments of a match, as `/matches/<match>/replay?moment=<moment>` shows them. */
export const MOMENTS = {
  /** Kanté intercepts van Dijk and Vardy scores. */
  interception: { match: 3754302, moment: 2118 },
  mahrezAtCity: { match: 3754290, moment: 1938 },
  welbeck: { match: 3754261, moment: 3771 },
  vardyAgainstUnited: { match: 3754186, moment: 897 },
  vardyVolley: { match: 3754275, moment: 2380 },
} as const;
