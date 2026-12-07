import { describe, expect, it } from 'vitest';
import { SparqlClient, SparqlError } from './wikidata-client.ts';
import { EMPTY_RESPONSE, SYNTHETIC_RESPONSE } from './wikidata.fixtures.ts';
import {
  buildQuery,
  candidatesFor,
  clubMatches,
  countryMatches,
  foldName,
  labelsFor,
  parseResponse,
  resolvePlayer,
  sparqlLabel,
} from './wikidata.ts';
import type { PlayerRef } from './wikidata.ts';

const player = (over: Partial<PlayerRef> & { name: string }): PlayerRef => ({
  playerId: 1,
  nickname: null,
  country: null,
  clubs: [],
  ...over,
});

const all = parseResponse(SYNTHETIC_RESPONSE);
const resolve = (p: PlayerRef) => resolvePlayer(p, candidatesFor(p, all));

describe('names and queries', () => {
  it('folds accents, case and punctuation', () => {
    expect(foldName('René  Aalto')).toBe('rene aalto');
    expect(foldName("N'Golo Kanté")).toBe('n golo kante');
    expect(foldName('Łukasz Fabiański')).toBe('lukasz fabianski');
  });

  it('looks up the nickname and the full name once each', () => {
    expect(labelsFor({ name: 'Ben Cole', nickname: 'Ben Cole' })).toEqual(['Ben Cole']);
    expect(labelsFor({ name: 'Benjamin Cole', nickname: 'Ben Cole' })).toEqual([
      'Ben Cole',
      'Benjamin Cole',
    ]);
    expect(labelsFor({ name: '  ', nickname: null })).toEqual([]);
  });

  it('escapes quotes and backslashes so a name cannot break out of the literal', () => {
    expect(sparqlLabel('Dara "The \\ Wall" O\'Neil')).toBe('"Dara \\"The \\\\ Wall\\" O\'Neil"@en');
    const q = buildQuery(['Tomas Brenner', 'Ivo Marsh']);
    expect(q).toContain('"Tomas Brenner"@en "Ivo Marsh"@en');
    expect(q).toContain('?precision >= 11');
    expect(q).toContain('DeprecatedRank');
  });
});

describe('parseResponse', () => {
  it('folds the country x club rows of one item into one candidate', () => {
    const c = all.find((x) => x.qid === 'Q9000001');
    expect(c).toMatchObject({
      birthDates: ['1991-03-14'],
      countries: ['United Kingdom'],
      clubs: ['Northvale City F.C.', 'Eastmoor United'],
    });
  });

  it('drops rows without an item, label or day-shaped date', () => {
    const out = parseResponse({
      results: {
        bindings: [
          {
            label: { type: 'literal', value: 'X' },
            birth: { type: 'literal', value: '1990-01-01T00:00:00Z' },
          },
          {
            label: { type: 'literal', value: 'X' },
            p: { type: 'uri', value: 'http://www.wikidata.org/entity/Q1' },
            birth: { type: 'literal', value: 'not a date' },
          },
        ],
      },
    });
    expect(out).toEqual([]);
  });
});

describe('country and club corroboration', () => {
  it('treats the home nations as one citizenship and honours aliases', () => {
    expect(countryMatches('England', ['United Kingdom'])).toBe(true);
    expect(countryMatches('Scotland', ['England'])).toBe(true);
    expect(countryMatches('Ivory Coast', ["Côte d'Ivoire"])).toBe(true);
    expect(countryMatches('England', ['France'])).toBe(false);
    expect(countryMatches(null, ['France'])).toBe(false);
  });

  it('matches clubs ignoring FC / A.F.C. noise but never a different club', () => {
    expect(clubMatches(['Leicester City'], ['Leicester City F.C.'])).toBe(true);
    expect(clubMatches(['AFC Bournemouth'], ['A.F.C. Bournemouth'])).toBe(true);
    expect(clubMatches(['Manchester City'], ['Manchester United F.C.'])).toBe(false);
    expect(clubMatches([], ['Anything'])).toBe(false);
  });
});

describe('resolvePlayer', () => {
  it('matches a unique footballer corroborated by country and club', () => {
    const r = resolve(
      player({ name: 'Tomas Brenner', country: 'England', clubs: ['Northvale City'] }),
    );
    expect(r).toMatchObject({
      status: 'matched',
      qid: 'Q9000001',
      birthDate: '1991-03-14',
      reason: 'name + country + club',
    });
  });

  it('matches through accents and the nickname', () => {
    expect(resolve(player({ name: 'Rene Aalto', country: 'Finland' }))).toMatchObject({
      status: 'matched',
      qid: 'Q9000005',
      reason: 'name + country',
    });
    expect(
      resolve(player({ name: 'Benjamin Cole', nickname: 'Ben Cole', clubs: ['Westfield Rovers'] })),
    ).toMatchObject({ status: 'matched', qid: 'Q9000007', reason: 'name + club' });
  });

  it('uses the club to separate namesakes', () => {
    const r = resolve(
      player({ name: 'Ivo Marsh', country: 'England', clubs: ['Westfield Rovers'] }),
    );
    expect(r).toMatchObject({ status: 'matched', qid: 'Q9000003' });
  });

  it('is ambiguous when two namesakes both fit', () => {
    const r = resolve(player({ name: 'Ivo Marsh', country: 'England', clubs: [] }));
    expect(r.status).toBe('ambiguous');
    expect(r.reason).toContain('2 candidates');
    expect(r.candidates.map((c) => c.qid).sort()).toEqual(['Q9000002', 'Q9000003']);
  });

  it('refuses an uncorroborated name match instead of guessing', () => {
    const r = resolve(
      player({ name: 'Lars Okafor', country: 'Nigeria', clubs: ['Northvale City'] }),
    );
    expect(r.status).toBe('ambiguous');
    expect(r.birthDate).toBeUndefined();
  });

  it('is ambiguous when one item carries two birth dates', () => {
    const r = resolve(player({ name: 'Dario Quill', country: 'Italy' }));
    expect(r.status).toBe('ambiguous');
    expect(r.reason).toContain('conflicting birth dates');
  });

  it('leaves an unknown name unknown (NULL, never 0)', () => {
    const r = resolve(player({ name: 'Nobody Atall', country: 'England' }));
    expect(r).toMatchObject({ status: 'unknown', candidates: [] });
    expect(r.birthDate).toBeUndefined();
    expect(parseResponse(EMPTY_RESPONSE)).toEqual([]);
  });
});

describe('SparqlClient', () => {
  const ok = (body: unknown): Response =>
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });

  it('POSTs the query with a generic user agent and returns the JSON', async () => {
    let seen: { init: RequestInit | undefined } = { init: undefined };
    const client = new SparqlClient({
      requestGapMs: 0,
      fetchImpl: ((_url: string, init?: RequestInit) => {
        seen = { init };
        return Promise.resolve(ok(SYNTHETIC_RESPONSE));
      }) as typeof fetch,
    });
    expect(await client.query('SELECT 1')).toEqual(SYNTHETIC_RESPONSE);
    expect(seen.init?.method).toBe('POST');
    expect(String(seen.init?.body)).toBe('query=SELECT+1');
    const headers = seen.init?.headers as Record<string, string>;
    expect(headers['user-agent']).toMatch(/^ScoutLens-pipeline/);
  });

  it('retries a 429 (honouring Retry-After) then succeeds', async () => {
    const sleeps: number[] = [];
    let calls = 0;
    const client = new SparqlClient({
      requestGapMs: 0,
      sleep: (ms) => {
        sleeps.push(ms);
        return Promise.resolve();
      },
      fetchImpl: (() => {
        calls += 1;
        return Promise.resolve(
          calls === 1
            ? new Response('slow down', { status: 429, headers: { 'retry-after': '3' } })
            : ok(EMPTY_RESPONSE),
        );
      }) as typeof fetch,
    });
    expect(await client.query('q')).toEqual(EMPTY_RESPONSE);
    expect(calls).toBe(2);
    expect(sleeps).toEqual([3000]);
  });

  it('fails fast on a 400 (our query is wrong) and gives up after the retries on 503', async () => {
    let calls = 0;
    const bad = new SparqlClient({
      requestGapMs: 0,
      fetchImpl: (() => {
        calls += 1;
        return Promise.resolve(new Response('MalformedQuery', { status: 400 }));
      }) as typeof fetch,
    });
    await expect(bad.query('q')).rejects.toMatchObject({ status: 400 });
    expect(calls).toBe(1);

    calls = 0;
    const down = new SparqlClient({
      retries: 2,
      requestGapMs: 0,
      sleep: () => Promise.resolve(),
      fetchImpl: (() => {
        calls += 1;
        return Promise.resolve(new Response('busy', { status: 503 }));
      }) as typeof fetch,
    });
    await expect(down.query('q')).rejects.toBeInstanceOf(SparqlError);
    expect(calls).toBe(3);
  });
});
