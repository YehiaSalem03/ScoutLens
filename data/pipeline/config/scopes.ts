/**
 * Ingest scopes: which StatsBomb competition-seasons a pipeline run loads.
 *
 * Design position: the scope is the ONLY place that decides how much data a run
 * touches, and the default is the small development scope. A larger scope is an
 * explicit opt-in (`DATA_SCOPE=big4_1516`), never a default of any command,
 * compose file or CI job (docs/adr/0008). An unknown scope name is an error and
 * does not fall back to anything, because silently loading 5 GB because of a
 * typo is the failure this file exists to prevent.
 *
 * Evidence for the counts: discovery probe on 2026-12-07 (docs/statsbomb-findings.md).
 */

export type ScopeName = 'fixture' | 'pl1516' | 'big4_1516' | 'types_test_1516' | 'full';

export type CompetitionKind = 'league' | 'tournament';

export interface CompSeasonSpec {
  competitionId: number;
  seasonId: number;
  kind: CompetitionKind;
  /** Human label used in logs when the provider has no name for it. */
  label: string;
  /**
   * Matches the competition-season should contain. This is the CLAIM that the
   * manifest compares with what the provider lists and what we retrieved
   * (Ligue 1 2015/16 lists 377 of 380: expected, shown as a caveat).
   */
  expectedMatches: number;
  /** Why this competition-season is in scope (the single-club releases are not). */
  provenance: string;
}

export type SourceKind = 'fixture' | 'statsbomb-open';

export interface Scope {
  name: ScopeName;
  source: SourceKind;
  /** Only for `fixture`: which synthetic set (a = one competition, b = two). */
  fixtureVariant?: FixtureVariant;
  compSeasons: CompSeasonSpec[];
}

export type FixtureVariant = 'a' | 'b';

export const DEFAULT_SCOPE: ScopeName = 'pl1516';

export const SCOPE_NAMES: readonly ScopeName[] = [
  'fixture',
  'pl1516',
  'big4_1516',
  'types_test_1516',
  'full',
];

const LEAGUE_PROVENANCE =
  'Full league season: every team has all its matches in StatsBomb Open Data, so percentiles and tables are meaningful.';

const PL_1516: CompSeasonSpec = {
  competitionId: 2,
  seasonId: 27,
  kind: 'league',
  label: 'Premier League 2015/16',
  expectedMatches: 380,
  provenance: `${LEAGUE_PROVENANCE} Development scope (docs/adr/0008).`,
};

const BIG4_EXTRA: CompSeasonSpec[] = [
  {
    competitionId: 11,
    seasonId: 27,
    kind: 'league',
    label: 'La Liga 2015/16',
    expectedMatches: 380,
    provenance: LEAGUE_PROVENANCE,
  },
  {
    competitionId: 12,
    seasonId: 27,
    kind: 'league',
    label: 'Serie A 2015/16',
    expectedMatches: 380,
    provenance: LEAGUE_PROVENANCE,
  },
  {
    competitionId: 7,
    seasonId: 27,
    kind: 'league',
    label: 'Ligue 1 2015/16',
    expectedMatches: 380,
    provenance: `${LEAGUE_PROVENANCE} Only 377 of 380 matches exist upstream; the gap is a caveat, not an error.`,
  },
];

const TOURNAMENTS: CompSeasonSpec[] = [
  {
    competitionId: 55,
    seasonId: 282,
    kind: 'tournament',
    label: 'Euro 2024',
    expectedMatches: 51,
    provenance: 'Tournament with every match present; pools never mix with league pools.',
  },
  {
    competitionId: 43,
    seasonId: 106,
    kind: 'tournament',
    label: 'World Cup 2022',
    expectedMatches: 64,
    provenance: 'Tournament with every match present; pools never mix with league pools.',
  },
];

/** Synthetic ids sit far above any real StatsBomb id so a fixture can never collide with real data. */
const FIXTURE_COMP_1: CompSeasonSpec = {
  competitionId: 9001,
  seasonId: 1,
  kind: 'league',
  label: 'Synthetic League 2099/00',
  expectedMatches: 2,
  provenance: 'Synthetic, StatsBomb-format fixture (data/pipeline/fixtures). Not real data.',
};

const FIXTURE_B: CompSeasonSpec[] = [
  { ...FIXTURE_COMP_1, expectedMatches: 1 },
  {
    competitionId: 9002,
    seasonId: 1,
    kind: 'league',
    label: 'Synthetic Cup 2099/00',
    expectedMatches: 1,
    provenance: 'Second synthetic competition so multi-competition features can be tested.',
  },
];

export function compSeasonId(competitionId: number, seasonId: number): string {
  return `${competitionId}_${seasonId}`;
}

export function specId(spec: CompSeasonSpec): string {
  return compSeasonId(spec.competitionId, spec.seasonId);
}

export function isFixtureVariant(v: string): v is FixtureVariant {
  return v === 'a' || v === 'b';
}

/**
 * Resolves a scope by name. `name` undefined means "not chosen", which is the
 * default scope; anything else must be a known name.
 */
export function resolveScope(name?: string, fixtureVariant: FixtureVariant = 'a'): Scope {
  const chosen = name === undefined || name === '' ? DEFAULT_SCOPE : name;
  switch (chosen) {
    case 'fixture':
      return {
        name: 'fixture',
        source: 'fixture',
        fixtureVariant,
        compSeasons: fixtureVariant === 'a' ? [FIXTURE_COMP_1] : FIXTURE_B,
      };
    case 'pl1516':
      return { name: 'pl1516', source: 'statsbomb-open', compSeasons: [PL_1516] };
    case 'big4_1516':
      return { name: 'big4_1516', source: 'statsbomb-open', compSeasons: [PL_1516, ...BIG4_EXTRA] };
    // The leagues of docs/type-test/PROTOCOL.md: without the Premier League, whose season is already known.
    case 'types_test_1516':
      return { name: 'types_test_1516', source: 'statsbomb-open', compSeasons: [...BIG4_EXTRA] };
    case 'full':
      return {
        name: 'full',
        source: 'statsbomb-open',
        compSeasons: [PL_1516, ...BIG4_EXTRA, ...TOURNAMENTS],
      };
    default:
      throw new Error(`unknown scope "${chosen}"; expected one of ${SCOPE_NAMES.join(', ')}`);
  }
}
