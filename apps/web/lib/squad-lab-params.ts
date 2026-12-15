/**
 * URL state of the squad lab: the team, the competition-season, the example flag and the scenario
 * (`a` the assignments, `ms` the minutes share, `fr` finishing regresses). A scenario link names
 * its players by id and season, not by shortlist entry, so it opens on a browser with an empty
 * shortlist: the lab fetches those players itself. The league adjustment is not in the link.
 */
import { TUNABLES } from '@scoutlens/shared';
import {
  createParser,
  createSearchParamsCache,
  parseAsArrayOf,
  parseAsInteger,
  parseAsString,
} from 'nuqs/server';
import type { WhatIfBody } from './api';
import type { ShortlistEntry } from './storage/shortlist-schema';

/** A flag written `?example=1` (or `true`); anything else is off. */
const parseAsFlag = createParser<boolean>({
  parse: (v) => (v === '1' || v === 'true' ? true : null),
  serialize: () => '1',
});

/** One player placed in one slot, as a scenario link carries it: `slot.playerId.comp`. */
export interface ScenarioAssignment {
  slot: string;
  player_id: number;
  comp: string;
}

const SLOT_PATTERN = /^[A-Z_]+\d*$/;
const COMP_PATTERN = /^[\w-]+$/;

export function formatAssignment(a: ScenarioAssignment): string {
  return `${a.slot}.${a.player_id}.${a.comp}`;
}

/** Null for anything that is not `slot.playerId.comp`, so a hand-edited link drops that part only. */
export function parseAssignment(text: string): ScenarioAssignment | null {
  const [slot, id, comp, ...rest] = text.split('.');
  if (rest.length > 0 || !slot || !id || !comp) return null;
  const player_id = Number(id);
  if (!SLOT_PATTERN.test(slot) || !Number.isInteger(player_id) || player_id <= 0) return null;
  if (!COMP_PATTERN.test(comp)) return null;
  return { slot, player_id, comp };
}

const parseAsAssignment = createParser<ScenarioAssignment>({
  parse: parseAssignment,
  serialize: formatAssignment,
  eq: (x, y) => formatAssignment(x) === formatAssignment(y),
});

const T = TUNABLES.squadLab;
export const MINUTES_SHARE = {
  min: T.minutesShareMin.value,
  max: 1,
  step: 0.05,
  initial: T.minutesShareDefault.value,
};

/** A share between the lowest the slider offers and 1; anything else is ignored. */
const parseAsMinutesShare = createParser<number>({
  parse: (v) => {
    const n = Number(v);
    if (v === '' || !Number.isFinite(n)) return null;
    return Math.min(MINUTES_SHARE.max, Math.max(MINUTES_SHARE.min, n));
  },
  serialize: (v) => String(Math.round(v * 100) / 100),
});

export const squadLabParsers = {
  team: parseAsInteger,
  comp: parseAsString,
  /** `?example=1`: preload a sample swap (a player from outside the team) instead of the shortlist. */
  example: parseAsFlag,
  /** The assignments of a scenario; each player loads from the player endpoint if not shortlisted. */
  a: parseAsArrayOf(parseAsAssignment),
  /** Minutes share; absent means the slider default. */
  ms: parseAsMinutesShare,
  /** `?fr=1`: finishing regresses. */
  fr: parseAsFlag,
};

export const squadLabParamsCache = createSearchParamsCache(squadLabParsers);

/** The shortlist-entry key (`playerId:comp`) of an assignment. */
export const assignmentKey = (a: Pick<ScenarioAssignment, 'player_id' | 'comp'>): string =>
  `${a.player_id}:${a.comp}`;

/** Slot to entry key, back to the list a link carries (sorted by slot so the URL is stable). */
export function assignmentsFromKeys(
  assigned: Readonly<Record<string, string>>,
): ScenarioAssignment[] {
  return Object.entries(assigned)
    .flatMap(([slot, key]) => {
      const at = key.indexOf(':');
      const player_id = Number(key.slice(0, at));
      const comp = key.slice(at + 1);
      return at > 0 && Number.isInteger(player_id) && comp ? [{ slot, player_id, comp }] : [];
    })
    .sort((x, y) => x.slot.localeCompare(y.slot));
}

/** The URL for a lab scenario, for links from elsewhere (the shadow team's "Try in Squad lab"). */
export function scenarioHref(args: {
  team?: number | null;
  comp?: string | null;
  assignments: readonly ScenarioAssignment[];
}): string {
  const q = new URLSearchParams();
  if (args.team) q.set('team', String(args.team));
  if (args.comp) q.set('comp', args.comp);
  if (args.assignments.length > 0) q.set('a', args.assignments.map(formatAssignment).join(','));
  const text = q.toString();
  return text ? `/squad-lab?${text}` : '/squad-lab';
}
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
