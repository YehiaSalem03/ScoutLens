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

export const LEICESTER = 22;

/** Moments of a match, as `/matches/<match>/replay?moment=<moment>` shows them. */
export const MOMENTS = {
  /** Kanté intercepts van Dijk and Vardy scores. */
  interception: { match: 3754302, moment: 2118 },
  mahrezAtCity: { match: 3754290, moment: 1938 },
  welbeck: { match: 3754261, moment: 3771 },
  vardyAgainstUnited: { match: 3754186, moment: 897 },
  vardyVolley: { match: 3754275, moment: 2380 },
} as const;
