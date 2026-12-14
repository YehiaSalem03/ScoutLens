/**
 * URL state of the squad lab: the team, the competition-season and the example flag. The assignments and sliders
 * are scratch work on top of a shortlist that lives in browser storage, so they are not a
 * shareable link (a link to someone else's browser could not resolve the shortlist anyway).
 */
import { TUNABLES } from '@scoutlens/shared';
import { createParser, createSearchParamsCache, parseAsInteger, parseAsString } from 'nuqs/server';
import type { WhatIfBody } from './api';
import type { ShortlistEntry } from './storage/shortlist-schema';

/** A flag written `?example=1` (or `true`); anything else is off. */
const parseAsFlag = createParser<boolean>({
  parse: (v) => (v === '1' || v === 'true' ? true : null),
  serialize: () => '1',
});

export const squadLabParsers = {
  team: parseAsInteger,
  comp: parseAsString,
  /** `?example=1`: preload a sample swap (a player from outside the team) instead of the shortlist. */
  example: parseAsFlag,
};

export const squadLabParamsCache = createSearchParamsCache(squadLabParsers);

const T = TUNABLES.squadLab;
export const MINUTES_SHARE = {
  min: T.minutesShareMin.value,
  max: 1,
  step: 0.05,
  initial: T.minutesShareDefault.value,
};
export const ADJUSTMENT = {
  min: T.adjustmentMin.value,
  max: T.adjustmentMax.value,
  step: 0.05,
  initial: T.adjustmentDefault.value,
};

export interface Assumptions {
  minutesShare: number;
  finishingRegresses: boolean;
  adjustment: number;
}

export const DEFAULT_ASSUMPTIONS: Assumptions = {
  minutesShare: MINUTES_SHARE.initial,
  finishingRegresses: false,
  adjustment: ADJUSTMENT.initial,
};

/** The request for one assigned slot. The incoming player's own season travels with them. */
export function buildWhatIfBody(args: {
  teamId: number;
  comp: string;
  slot: WhatIfBody['slot'];
  outgoingId: number;
  incoming: Pick<ShortlistEntry, 'player_id' | 'comp_season'>;
  assumptions: Assumptions;
}): WhatIfBody {
  return {
    teamId: args.teamId,
    comp: args.comp,
    slot: args.slot,
    outgoingId: args.outgoingId,
    incomingId: args.incoming.player_id,
    incomingComp: args.incoming.comp_season,
    minutesShare: args.assumptions.minutesShare,
    finishingRegresses: args.assumptions.finishingRegresses,
    adjustment: args.assumptions.adjustment,
  };
}

/** Signed to one decimal-place style: +0.1, 0.0, -0.5. */
export function signed(value: number, digits: number): string {
  const text = Math.abs(value).toFixed(digits);
  if (value > 0) return `+${text}`;
  if (value < 0) return `-${text}`;
  return text;
}
