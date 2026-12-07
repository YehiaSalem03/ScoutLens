/**
 * Wikidata age matching: pure logic (query building, response parsing, candidate choice).
 *
 * Design position: StatsBomb lineups carry no birth date (docs/statsbomb-findings.md,
 * correction row 3), so age comes from Wikidata (CC0). A WRONG age is worse than no
 * age: it would put a veteran in an "under 21" shortlist with full confidence. So a
 * birth date is accepted only when the name matches a footballer AND the country or a
 * club corroborates it AND exactly one candidate (with exactly one birth date)
 * survives. Anything less certain goes to a human review file, and a player with no
 * candidate stays NULL: never a guess, never 0.
 *
 * The network lives in wikidata-client.ts; everything here is deterministic so it can
 * be tested against recorded synthetic responses.
 */

/** What the matcher knows about a StatsBomb player. */
export interface PlayerRef {
  playerId: number;
  name: string;
  nickname: string | null;
  country: string | null;
  /** Every club the player appeared for in scope (a January transfer gives two). */
  clubs: string[];
}

/** One Wikidata footballer that carried a requested label. Dates are day-precision `YYYY-MM-DD`. */
export interface Candidate {
  qid: string;
  /** The label or alias that matched the request (as returned by Wikidata). */
  label: string;
  birthDates: string[];
  countries: string[];
  clubs: string[];
}

export type MatchStatus = 'matched' | 'ambiguous' | 'unknown';

export interface MatchResult {
  status: MatchStatus;
  /** Set when `status` is `matched`. */
  qid?: string;
  birthDate?: string;
  /** Why the outcome was not a clean match (also written to the review CSV). */
  reason: string;
  /** Name-matched candidates, kept so a reviewer's pick can be applied without the network. */
  candidates: Candidate[];
}

/** Minimum Wikidata time precision accepted as a birth date: 11 = day (9 = year, 10 = month). */
export const MIN_BIRTH_DATE_PRECISION = 11;

/** Names per SPARQL request: keeps the VALUES block small enough for the public endpoint's time limit. */
export const NAMES_PER_QUERY = 25;

/** Lowercases and strips diacritics, punctuation and spacing so "Rúben  Neves" equals "ruben neves". */
export function foldName(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{Diacritic}/gu, '')
    .replaceAll('ß', 'ss')
    .replaceAll('ø', 'o')
    .replaceAll('đ', 'd')
    .replaceAll('ł', 'l')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** Labels to look up for a player: the full name and the nickname, deduplicated by folded form. */
export function labelsFor(player: Pick<PlayerRef, 'name' | 'nickname'>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of [player.nickname, player.name]) {
    const v = raw?.trim();
    if (!v) continue;
    const key = foldName(v);
    if (key.length === 0 || seen.has(key)) continue;
    seen.add(key);
    out.push(v);
  }
  return out;
}

/** A SPARQL string literal with a language tag; quotes and backslashes are escaped (names contain `'` and `"`). */
export function sparqlLabel(value: string): string {
  const escaped = value
    .replaceAll('\\', '\\\\')
    .replaceAll('"', '\\"')
    .replaceAll('\n', ' ')
    .replaceAll('\r', ' ');
  return `"${escaped}"@en`;
}

/**
 * The batch query. Birth date must be day precision and not deprecated; country (P27)
 * and club (P54, which includes past clubs) are OPTIONAL so a sparse item is still a
 * candidate. Several rows per item (countries x clubs) are folded by parseResponse.
 */
export function buildQuery(labels: string[]): string {
  return `SELECT ?label ?p ?birth ?countryLabel ?clubLabel WHERE {
  VALUES ?label { ${labels.map(sparqlLabel).join(' ')} }
  ?p rdfs:label|skos:altLabel ?label .
  ?p wdt:P31 wd:Q5 ; wdt:P106 wd:Q937857 .
  ?p p:P569 ?bs . ?bs ps:P569 ?birth ; psv:P569 ?bv ; wikibase:rank ?rank .
  ?bv wikibase:timePrecision ?precision .
  FILTER(?precision >= ${MIN_BIRTH_DATE_PRECISION} && ?rank != wikibase:DeprecatedRank)
  OPTIONAL { ?p wdt:P27 ?c . ?c rdfs:label ?countryLabel . FILTER(lang(?countryLabel) = "en") }
  OPTIONAL { ?p wdt:P54 ?t . ?t rdfs:label ?clubLabel . FILTER(lang(?clubLabel) = "en") }
}`;
}

interface SparqlBinding {
  [variable: string]: { type: string; value: string } | undefined;
}

export interface SparqlResponse {
  results: { bindings: SparqlBinding[] };
}

/** Wikidata returns `1987-01-11T00:00:00Z` for a date; the day is the first 10 characters. A BCE or malformed value is dropped. */
function toDay(value: string): string | null {
  return /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null;
}

function qidOf(uri: string): string | null {
  const m = /\/(Q\d+)$/.exec(uri);
  return m ? (m[1] as string) : null;
}

/** Folds result rows into one Candidate per (requested label, item). */
export function parseResponse(response: SparqlResponse): Candidate[] {
  const byKey = new Map<string, Candidate>();
  for (const b of response.results.bindings) {
    const qid = b['p'] ? qidOf(b['p'].value) : null;
    const label = b['label']?.value;
    const day = b['birth'] ? toDay(b['birth'].value) : null;
    if (!qid || !label || !day) continue;
    const key = `${foldName(label)}|${qid}`;
    let c = byKey.get(key);
    if (!c) {
      c = { qid, label, birthDates: [], countries: [], clubs: [] };
      byKey.set(key, c);
    }
    if (!c.birthDates.includes(day)) c.birthDates.push(day);
    const country = b['countryLabel']?.value;
    if (country && !c.countries.includes(country)) c.countries.push(country);
    const club = b['clubLabel']?.value;
    if (club && !c.clubs.includes(club)) c.clubs.push(club);
  }
  return [...byKey.values()];
}

const COUNTRY_ALIASES: Record<string, string> = {
  'ivory coast': 'cote d ivoire',
  'republic of ireland': 'ireland',
  'korea republic': 'south korea',
  'kingdom of the netherlands': 'netherlands',
  'korea south': 'south korea',
  'venezuela bolivarian republic': 'venezuela',
  'dr congo': 'democratic republic of the congo',
  'congo dr': 'democratic republic of the congo',
  'cape verde': 'cabo verde',
  'czech republic': 'czechia',
  'north macedonia': 'macedonia',
  'fyr macedonia': 'macedonia',
  'united states': 'united states of america',
  usa: 'united states of america',
};

/** The four home nations are one citizenship (United Kingdom) in Wikidata but separate in StatsBomb. */
const HOME_NATIONS = new Set([
  'england',
  'scotland',
  'wales',
  'northern ireland',
  'united kingdom',
]);

function canonicalCountry(value: string): string {
  const f = foldName(value);
  return COUNTRY_ALIASES[f] ?? f;
}

export function countryMatches(statsbomb: string | null, wikidata: string[]): boolean {
  if (!statsbomb) return false;
  const want = canonicalCountry(statsbomb);
  return wikidata.some((w) => {
    const got = canonicalCountry(w);
    return got === want || (HOME_NATIONS.has(want) && HOME_NATIONS.has(got));
  });
}

/** Club-name noise: legal suffixes and "FC"/"AFC" in any punctuation, removed before comparing. */
function foldClub(value: string): string {
  return foldName(value)
    .replace(/\b(a ?f ?c|f ?c|c ?f|a ?c)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** "Leicester City" matches "Leicester City F.C."; a bare prefix such as "Manchester" never matches two different clubs because both sides are folded whole. */
export function clubMatches(statsbombClubs: string[], wikidataClubs: string[]): boolean {
  const have = new Set(wikidataClubs.map(foldClub).filter((c) => c.length > 0));
  return statsbombClubs.some((c) => {
    const f = foldClub(c);
    return f.length > 0 && have.has(f);
  });
}

interface Scored {
  candidate: Candidate;
  club: boolean;
  country: boolean;
}

/** Decides one player from candidates already filtered to the player's own labels. */
export function resolvePlayer(player: PlayerRef, candidates: Candidate[]): MatchResult {
  if (candidates.length === 0)
    return { status: 'unknown', reason: 'no Wikidata footballer with this name', candidates: [] };

  const scored: Scored[] = candidates.map((candidate) => ({
    candidate,
    club: clubMatches(player.clubs, candidate.clubs),
    country: countryMatches(player.country, candidate.countries),
  }));
  const both = scored.filter((s) => s.club && s.country);
  const clubOnly = scored.filter((s) => s.club);
  const countryOnly = scored.filter((s) => s.country);
  const survivors = both.length > 0 ? both : clubOnly.length > 0 ? clubOnly : countryOnly;

  if (survivors.length === 0)
    return {
      status: 'ambiguous',
      reason: 'name matches but neither country nor club corroborates',
      candidates,
    };
  const qids = new Set(survivors.map((s) => s.candidate.qid));
  if (qids.size > 1)
    return {
      status: 'ambiguous',
      reason: `${qids.size} candidates match country/club`,
      candidates,
    };
  // One item can appear under both the nickname and the full name: merge its dates.
  const dates = new Set(survivors.flatMap((s) => s.candidate.birthDates));
  const only = survivors[0] as Scored;
  if (dates.size !== 1)
    return {
      status: 'ambiguous',
      reason: `${only.candidate.qid} has ${dates.size} conflicting birth dates`,
      candidates,
    };
  return {
    status: 'matched',
    qid: only.candidate.qid,
    birthDate: [...dates][0] as string,
    reason:
      both.length > 0 ? 'name + country + club' : only.club ? 'name + club' : 'name + country',
    candidates,
  };
}

/**
 * The candidates whose returned label equals one of this player's labels (accent- and
 * case-insensitive), merged by item so one footballer found under both his nickname
 * and full name is a single candidate.
 */
export function candidatesFor(player: PlayerRef, all: Candidate[]): Candidate[] {
  const wanted = new Set(labelsFor(player).map(foldName));
  const byQid = new Map<string, Candidate>();
  for (const c of all) {
    if (!wanted.has(foldName(c.label))) continue;
    const have = byQid.get(c.qid);
    if (!have) {
      byQid.set(c.qid, {
        ...c,
        birthDates: [...c.birthDates],
        countries: [...c.countries],
        clubs: [...c.clubs],
      });
      continue;
    }
    for (const d of c.birthDates) if (!have.birthDates.includes(d)) have.birthDates.push(d);
    for (const d of c.countries) if (!have.countries.includes(d)) have.countries.push(d);
    for (const d of c.clubs) if (!have.clubs.includes(d)) have.clubs.push(d);
  }
  return [...byQid.values()];
}
