import { describe, expect, it } from 'vitest';
import { FileTransport, HttpTransport, TransportError } from './transport.ts';
import { fixtureDir } from './test-support.ts';

const ok = (body: string): Response =>
  new Response(new TextEncoder().encode(body), { status: 200 });

describe('HttpTransport', () => {
  it('retries 429 and 5xx with exponential backoff, then succeeds', async () => {
    const statuses = [429, 503];
    const waits: number[] = [];
    const t = new HttpTransport('http://x', {
      baseDelayMs: 100,
      sleep: (ms) => {
        waits.push(ms);
        return Promise.resolve();
      },
      fetchImpl: () =>
        Promise.resolve(
          statuses.length ? new Response('', { status: statuses.shift() }) : ok('[1]'),
        ),
    });
    await expect(t.getText('a.json')).resolves.toBe('[1]');
    expect(waits).toEqual([100, 200]);
  });

  it('fails fast on 404 (a fact about the data, not a transient fault)', async () => {
    let calls = 0;
    const t = new HttpTransport('http://x', {
      fetchImpl: () => {
        calls++;
        return Promise.resolve(new Response('', { status: 404 }));
      },
      sleep: () => Promise.resolve(),
    });
    await expect(t.getText('missing.json')).rejects.toMatchObject({
      status: 404,
      retryable: false,
    });
    expect(calls).toBe(1);
  });

  it('gives up after the retry budget and reports the last status', async () => {
    let calls = 0;
    const t = new HttpTransport('http://x', {
      retries: 2,
      sleep: () => Promise.resolve(),
      fetchImpl: () => {
        calls++;
        return Promise.resolve(new Response('', { status: 500 }));
      },
    });
    await expect(t.getText('a')).rejects.toBeInstanceOf(TransportError);
    expect(calls).toBe(3);
  });

  it('retries a network error', async () => {
    let calls = 0;
    const t = new HttpTransport('http://x', {
      sleep: () => Promise.resolve(),
      fetchImpl: () => {
        calls++;
        return calls === 1
          ? Promise.reject(new Error('socket hang up'))
          : Promise.resolve(ok('{}'));
      },
    });
    await expect(t.getText('a')).resolves.toBe('{}');
  });

  it('decodes bytes as UTF-8 explicitly and strips a BOM (trap 3)', async () => {
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode('"César"')]);
    const t = new HttpTransport('http://x', {
      fetchImpl: () => Promise.resolve(new Response(bytes)),
    });
    await expect(t.getText('a')).resolves.toBe('"César"');
  });
});

describe('FileTransport', () => {
  it('reads fixture files and reports a missing file as a 404', async () => {
    const t = new FileTransport(fixtureDir('a'));
    expect(JSON.parse(await t.getText('competitions.json'))).toHaveLength(1);
    await expect(t.getText('events/1.json')).rejects.toMatchObject({ status: 404 });
  });
});
