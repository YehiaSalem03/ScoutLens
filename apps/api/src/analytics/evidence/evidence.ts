/**
 * Evidence packs: what moved, and how much of the move the named causes explain.
 *
 * Design position: a flagged step is only half an answer; "why" needs the contributors that
 * add up to it. When the named contributors explain less than half of the swing, the pack says
 * so in a caveat instead of letting the top cause stand in for the whole story (a caveat
 * qualifies the figures, it is never an insight). Pure functions: the DuckDB drill-downs
 * (team_match, player_match) are built on top of this by the callers.
 */
import { TUNABLES } from '@scoutlens/shared';
import type { Flag } from '../anomalies/anomalies';

export interface Contributor {
  name: string;
  /** Signed contribution to the swing, in the swing's own unit. */
  delta: number;
}

export interface EvidencePack {
  flagged: Flag[];
  /** Contributors ranked by the size of their contribution, with their share of the swing. */
  causes: (Contributor & { share_pct: number | null })[];
  /** Share of the swing the named causes account for; NULL when there is no swing. */
  coverage_pct: number | null;
  /** Set when coverage is below the configured share; NULL otherwise. */
  caveat: string | null;
  /** One line saying what the pack was computed from, for the card's insight basis. */
  basis: string;
}

const ROUND_PLACES = 1;

export function buildEvidencePack(input: {
  flagged: Flag[];
  contributors: Contributor[];
  /** The swing the contributors should add up to, e.g. the flagged step's delta. */
  swing: number;
  basis: string;
}): EvidencePack {
  const { swing } = input;
  const causes = [...input.contributors]
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
    .map((c) => ({
      ...c,
      share_pct: swing === 0 ? null : round((100 * c.delta) / swing),
    }));

  const explained = input.contributors.reduce((s, c) => s + c.delta, 0);
  const coverage = swing === 0 ? null : round((100 * explained) / swing);
  const floor = TUNABLES.anomalies.evidenceCoveragePct.value;
  const caveat =
    coverage !== null && Math.abs(coverage) < floor
      ? `The named contributors explain ${coverage}% of the change; the rest is not attributed.`
      : null;

  return { flagged: input.flagged, causes, coverage_pct: coverage, caveat, basis: input.basis };
}

function round(value: number): number {
  const f = 10 ** ROUND_PLACES;
  return Math.round(value * f) / f;
}
