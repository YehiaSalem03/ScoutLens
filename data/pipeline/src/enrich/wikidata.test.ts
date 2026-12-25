import { describe, expect, it } from 'vitest';
import { SparqlClient, SparqlError } from './wikidata-client.ts';
import { EMPTY_RESPONSE, SYNTHETIC_RESPONSE } from './wikidata.fixtures.ts';
import {
  buildQuery,
  candidatesFor,
  clubMatches,
  countryMatches,
  foldName,
  footOf,
  heightCmOf,
  labelsFor,
  parseResponse,
  profileOf,
  resolvePlayer,
  sparqlLabel,
  unaccented,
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
    expect(q).toContain('"Tomas Brenner"@en "Tomas Brenner"@mul "Ivo Marsh"@en');
    expect(q).toContain('?precision >= 11');
    expect(q).toContain('DeprecatedRank');
  });

  it('also asks for the unaccented spelling, because labels are matched exactly', () => {
    expect(unaccented('Dušan Vranić')).toBe('Dusan Vranic');
    expect(unaccented('Łukasz Ødegård')).toBe('Lukasz Odegard');
    const q = buildQuery(['Dušan Vranić']);
    expect(q).toContain('"Dušan Vranić"@en');
    expect(q).toContain('"Dusan Vranic"@en');
  });

  it('reads every club, not only the preferred (current) one', () => {
    const q = buildQuery(['Tomas Brenner']);
    expect(q).toContain('ps:P54');
    expect(q).not.toContain('wdt:P54');
  });
});

describe('parseResponse', () => {
  it('folds the country x club rows of one item into one candidate', () => {
    const c = all.find((x) => x.qid === 'Q9000001');
    expect(c).toMatchObject({
      birthDates: ['1991-03-14'],
      countries: ['United Kingdom'],
      clubs: ['Northvale City F.C.', 'Eastmoor United'],
      heightsCm: [185],
      feet: ['right'],
      sportCountries: ['England'],
    });
  });

  it('asks for height, preferred foot and country for sport as optional context', () => {
    const q = buildQuery(['Tomas Brenner']);
    expect(q).toContain('P2048');
    expect(q).toContain('P8006');
    expect(q).toContain('P1532');
    // OPTIONAL: an item without them must still be a candidate.
    expect(q).toMatch(/OPTIONAL \{ \?p p:P2048/);
  });

  it('selects every variable the parser reads', () => {
    const select = /SELECT (.*) WHERE/.exec(buildQuery(['Tomas Brenner']))?.[1] ?? '';
    for (const v of ['heightM', 'footLabel', 'sportCountryLabel']) {
      expect(select).toContain('?' + v);
    }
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

  it('prefers the namesake with the club when both share the country', () => {
    const r = resolve(
      player({ name: 'Dušan Vranić', country: 'Serbia', clubs: ['Northvale City'] }),
    );
    expect(r).toMatchObject({ status: 'matched', qid: 'Q9000010', birthDate: '1992-02-20' });
  });

  it('sends a country-only match to review when the club is missing from the item', () => {
    const p = player({ name: 'Dušan Vranić', country: 'Serbia', clubs: ['Northvale City'] });
    const bare = candidatesFor(p, all).filter((c) => c.qid === 'Q9000009');
    const r = resolvePlayer(p, bare);
    expect(r.status).toBe('ambiguous');
    expect(r.reason).toContain('club is not on the Wikidata item');
    expect(r.birthDate).toBeUndefined();
    // Without a recorded club (an unused substitute) there is nothing to contradict the match.
    expect(resolvePlayer({ ...p, clubs: [] }, bare).status).toBe('matched');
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

describe('height, foot and nationality', () => {
  it('reads the normalised height in metres and rejects implausible values', () => {
    expect(heightCmOf('1.85')).toBe(185);
    expect(heightCmOf('+1.8')).toBe(180);
    expect(heightCmOf('185')).toBe(185);
    expect(heightCmOf('17')).toBeNull();
    expect(heightCmOf('0')).toBeNull();
    expect(heightCmOf('tall')).toBeNull();
  });

  it('normalises the foot label', () => {
    expect(footOf('right-handed')).toBe('right');
    expect(footOf('Left foot')).toBe('left');
    expect(footOf('both feet')).toBe('both');
    expect(footOf('ambidextrous')).toBe('both');
    expect(footOf('two-footedness')).toBe('both');
    expect(footOf('left-footedness')).toBe('left');
    expect(footOf('unknown')).toBeNull();
  });

  it('builds a profile from the matched candidate, taking the home nation from StatsBomb', () => {
    const tomas = all.find((c) => c.qid === 'Q9000001') as (typeof all)[number];
    expect(profileOf(tomas, 'England')).toEqual({
      heightCm: 185,
      preferredFoot: 'right',
      nationality: 'England',
    });
    // StatsBomb's country is not among the Wikidata ones: keep Wikidata's single value.
    expect(profileOf(tomas, 'Norway').nationality).toBe('England');
  });

  it('leaves a field NULL when Wikidata holds conflicting values', () => {
    const mina = candidatesFor(player({ name: 'Mina Vale' }), all)[0] as (typeof all)[number];
    expect(mina.heightsCm).toEqual([170, 172]);
    expect(profileOf(mina, 'Wales')).toEqual({
      heightCm: null,
      preferredFoot: 'left',
      nationality: 'Wales',
    });
  });

  it('an item with no context gives an all-NULL profile, never zeros', () => {
    const lars = all.find((c) => c.qid === 'Q9000004') as (typeof all)[number];
    expect(profileOf(lars, null)).toEqual({
      heightCm: null,
      preferredFoot: null,
      nationality: 'Norway',
    });
  });
});
