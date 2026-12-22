/** Hand-made set-piece data for the card's tests; the counts in the tests are counted from it. */
import type { TeamSetPieces } from '@/lib/api';
import { makeCard } from '@/test/factories';

type Row = Record<string, unknown>;

const row = (side: string, origin: string, over: Row): Row => ({
  side,
  origin,
  restarts: null,
  shots: 0,
  goals: 0,
  xg: 0,
  ...over,
});

const rowsOf = (side: string): Row[] => [
  row(side, 'corner', {
    restarts: 10,
    shots: 4,
    goals: 1,
    xg: 0.8,
    rank_xg: 1,
    rank_xg_lo: 1,
    rank_xg_hi: 3,
    rank_shots: 4,
    rank_shots_lo: 2,
    rank_shots_hi: 6,
  }),
  row(side, 'free_kick', { restarts: 5, shots: 2, goals: 0, xg: 0.3 }),
  row(side, 'direct_free_kick', { restarts: 1, shots: 1, goals: 0, xg: 0.1 }),
  row(side, 'long_throw', { restarts: 2 }),
  row(side, 'penalty', { shots: 1, goals: 1, xg: 0.8 }),
  row(side, 'open_play', { shots: 20, goals: 3, xg: 2.5 }),
];

const kpi = (side: string, over: Row): Row => ({
  ...row(side, 'set_pieces', { restarts: 18, shots: 7, goals: 1, xg: 1.2 }),
  id: `set_pieces_${side}`,
  goals_lo: 0,
  goals_hi: 3,
  matches: 5,
  of: 6,
  ...over,
});

export const FOR_RANKS = {
  rank_xg: 2,
  rank_xg_lo: 1,
  rank_xg_hi: 4,
  rank_shots: 1,
  rank_shots_lo: 1,
  rank_shots_hi: 1,
};
export const AGAINST_RANKS = {
  rank_xg: 5,
  rank_xg_lo: 3,
  rank_xg_hi: 6,
  rank_shots: 3,
  rank_shots_lo: 2,
  rank_shots_hi: 5,
};

export const setPiecesCard = (over: { for?: Row; against?: Row } = {}) =>
  makeCard({
    id: 'set_pieces',
    title: 'Set pieces',
    type: 'table',
    rows: [...rowsOf('for'), ...rowsOf('against')],
    kpis: [
      kpi('for', { ...FOR_RANKS, ...over.for }),
      kpi('against', { ...AGAINST_RANKS, ...over.against }),
    ],
    meta: { own_goals: { for: 1, against: 0 } },
  });

type Shot = TeamSetPieces['shots']['for'][number];

export const shot = (id: string, over: Partial<Shot>): Shot => ({
  event_id: id,
  minute: 10,
  x: 108,
  y: 40,
  xg: 0.1,
  outcome: 'Off T',
  is_goal: false,
  body_part: 'Head',
  player_id: 7,
  player: 'Test Header',
  origin: 'corner',
  ...over,
});

export const SHOTS: TeamSetPieces = {
  team_id: 1,
  comp_season: '2_27',
  shots: {
    for: [
      shot('a', { xg: 0.5, outcome: 'Goal', is_goal: true }),
      shot('b', { xg: 0.3, minute: 20 }),
      shot('c', { xg: 0.3, origin: 'free_kick', minute: 30 }),
      shot('d', { xg: 0.1, origin: 'direct_free_kick', x: 95, player: 'Test Taker' }),
    ],
    against: [shot('e', { xg: 0.2, player: 'Other Player' })],
  },
  targets: [{ player_id: 7, name: 'Test Header', shots: 3, goals: 1, xg: 1.1 }],
  takers: [
    {
      player_id: 8,
      name: 'Test Taker',
      corners: 9,
      free_kicks: 1,
      long_throws: 0,
      direct_free_kicks: 1,
      direct_goals: 0,
      shots: 5,
      goals: 1,
      xg: 1.04,
    },
  ],
};
