/**
 * Recorded SYNTHETIC SPARQL responses for the Wikidata tests.
 *
 * Names, items (Q9000xxx) and dates are invented; the response SHAPE is what the real
 * endpoint returns (checked against a live query on 2026-12-07: `application/sparql-results+json`,
 * `p` as an entity URI, `birth` as `xsd:dateTime`, one row per country x club).
 * No real player data is embedded here.
 */
import type { SparqlResponse } from './wikidata.ts';

type Row = { label: string; qid: string; birth: string; country?: string; club?: string };

function response(rows: Row[]): SparqlResponse {
  return {
    results: {
      bindings: rows.map((r) => ({
        label: { type: 'literal', value: r.label },
        p: { type: 'uri', value: `http://www.wikidata.org/entity/${r.qid}` },
        birth: { type: 'literal', value: `${r.birth}T00:00:00Z` },
        ...(r.country ? { countryLabel: { type: 'literal', value: r.country } } : {}),
        ...(r.club ? { clubLabel: { type: 'literal', value: r.club } } : {}),
      })),
    },
  };
}

/** Two rows for one item (country x club product), one namesake pair, one alias-only hit. */
export const SYNTHETIC_RESPONSE: SparqlResponse = response([
  // Unique, corroborated by club AND country (rows multiply per club).
  {
    label: 'Tomas Brenner',
    qid: 'Q9000001',
    birth: '1991-03-14',
    country: 'United Kingdom',
    club: 'Northvale City F.C.',
  },
  {
    label: 'Tomas Brenner',
    qid: 'Q9000001',
    birth: '1991-03-14',
    country: 'United Kingdom',
    club: 'Eastmoor United',
  },
  // Namesakes: two different footballers called Ivo Marsh, both English.
  {
    label: 'Ivo Marsh',
    qid: 'Q9000002',
    birth: '1989-07-01',
    country: 'United Kingdom',
    club: 'Southbrook Town F.C.',
  },
  {
    label: 'Ivo Marsh',
    qid: 'Q9000003',
    birth: '1999-12-30',
    country: 'United Kingdom',
    club: 'Westfield Rovers',
  },
  // Name matches but nothing corroborates (foreign namesake).
  {
    label: 'Lars Okafor',
    qid: 'Q9000004',
    birth: '1985-02-02',
    country: 'Norway',
    club: 'Fjord IL',
  },
  // Accented label; StatsBomb spelling has no accent.
  {
    label: 'René Aalto',
    qid: 'Q9000005',
    birth: '1995-05-05',
    country: 'Finland',
    club: 'Northvale City F.C.',
  },
  // Conflicting dates on one item.
  {
    label: 'Dario Quill',
    qid: 'Q9000006',
    birth: '1990-01-01',
    country: 'Italy',
    club: 'Eastmoor United',
  },
  {
    label: 'Dario Quill',
    qid: 'Q9000006',
    birth: '1990-01-02',
    country: 'Italy',
    club: 'Eastmoor United',
  },
  // Found under the nickname only.
  {
    label: 'Ben Cole',
    qid: 'Q9000007',
    birth: '1998-09-09',
    country: 'Wales',
    club: 'Westfield Rovers',
  },
]);

/** An empty answer: the endpoint returns zero bindings for names it does not know. */
export const EMPTY_RESPONSE: SparqlResponse = { results: { bindings: [] } };
