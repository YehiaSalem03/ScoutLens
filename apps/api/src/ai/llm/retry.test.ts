import { afterEach, describe, expect, it, vi } from 'vitest';
import { CircuitBreaker } from './circuit-breaker';
import { openAiTransportFactory } from './llm-client';
import { backoffMs, isDailyQuota, isRetryable, retryAfterMs, withRetry } from './retry';

const err = (status: number | undefined, message = 'x') =>
  Object.assign(new Error(message), { status });
const limited = (headers: Record<string, string>, message = 'Rate limit reached') =>
  Object.assign(new Error(message), { status: 429, headers: new Headers(headers) });

describe('isRetryable', () => {
  it.each([400, 401, 403, 404, 422])('fails fast on %i', (s) => {
    expect(isRetryable(err(s))).toBe(false);
  });
  it.each([429, 500, 502, 503])('retries %i', (s) => {
    expect(isRetryable(err(s))).toBe(true);
  });
  it('retries a connection error with no status', () => {
    expect(isRetryable(err(undefined, 'ECONNRESET'))).toBe(true);
  });
  it('fails fast on a non-retryable marker even under a 429/500', () => {
    expect(isRetryable(err(429, 'insufficient_quota: you exceeded'))).toBe(false);
    expect(isRetryable(err(500, 'Incorrect API key provided'))).toBe(false);
  });
});

describe('backoff', () => {
  it('doubles from 0.5s and is capped at 8s', () => {
    expect([0, 1, 2, 3, 4, 5, 9].map(backoffMs)).toEqual([500, 1000, 2000, 4000, 8000, 8000, 8000]);
  });
});

describe('withRetry', () => {
  it('retries a 429 then succeeds, sleeping with backoff', async () => {
    const sleep = vi.fn(async () => {});
    const run = vi.fn().mockRejectedValueOnce(err(429)).mockResolvedValueOnce('ok');
    const r = await withRetry(run, { maxRetries: 3, sleep });
    expect(r).toEqual({ value: 'ok', attempts: 2 });
    expect(sleep).toHaveBeenCalledWith(500);
  });

  it('does not retry a 401', async () => {
    const run = vi.fn().mockRejectedValue(err(401));
    await expect(withRetry(run, { maxRetries: 3, sleep: async () => {} })).rejects.toThrow();
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('stops after maxRetries', async () => {
    const run = vi.fn().mockRejectedValue(err(503));
    await expect(withRetry(run, { maxRetries: 2, sleep: async () => {} })).rejects.toThrow();
    expect(run).toHaveBeenCalledTimes(3);
  });
});

describe('rate limits', () => {
  it('reads the wait from retry-after-ms, retry-after, or the "try again in" text', () => {
    expect(retryAfterMs(limited({ 'retry-after-ms': '1500' }))).toBe(1500);
    expect(retryAfterMs(limited({ 'retry-after': '12' }))).toBe(12_000);
    expect(retryAfterMs(limited({}, 'Please try again in 25.38s.'))).toBeCloseTo(25_380);
    expect(retryAfterMs(limited({}, 'Please try again in 1m2.5s.'))).toBeCloseTo(62_500);
    expect(retryAfterMs(limited({}, 'Please try again in 520ms.'))).toBe(520);
    expect(retryAfterMs(limited({}))).toBeNull();
    expect(retryAfterMs(err(503))).toBeNull();
  });

  it('waits out the wait a 429 names instead of the short backoff', async () => {
    const sleep = vi.fn(async () => {});
    const run = vi
      .fn()
      .mockRejectedValueOnce(limited({ 'retry-after': '20' }))
      .mockResolvedValueOnce('ok');
    expect(await withRetry(run, { maxRetries: 3, sleep })).toEqual({ value: 'ok', attempts: 2 });
    expect(sleep).toHaveBeenCalledWith(20_250);
  });

  it('fails at once when the named waits add up past the cap (a daily limit)', async () => {
    const long = vi.fn().mockRejectedValue(limited({ 'retry-after': '3600' }));
    await expect(withRetry(long, { maxRetries: 3, sleep: async () => {} })).rejects.toThrow();
    expect(long).toHaveBeenCalledTimes(1);
    const repeated = vi.fn().mockRejectedValue(limited({ 'retry-after': '25' }));
    await expect(withRetry(repeated, { maxRetries: 3, sleep: async () => {} })).rejects.toThrow();
    expect(repeated).toHaveBeenCalledTimes(2);
  });
});

describe('CircuitBreaker', () => {
  it('opens after 3 consecutive failures, probes after 5 minutes, closes on success', () => {
    let t = 0;
    const b = new CircuitBreaker({ failureThreshold: 3, openMs: 300_000, now: () => t });
    b.onFailure();
    b.onFailure();
    expect(b.state()).toBe('closed');
    b.onFailure();
    expect(b.state()).toBe('open');
    expect(b.tryAcquire()).toBe(false);
    t = 300_000;
    expect(b.state()).toBe('half_open');
    expect(b.tryAcquire()).toBe(true);
    expect(b.tryAcquire()).toBe(false); // one probe at a time
    b.onSuccess();
    expect(b.state()).toBe('closed');
  });

  it('a failed probe re-opens for another full window', () => {
    let t = 0;
    const b = new CircuitBreaker({ failureThreshold: 1, openMs: 1000, now: () => t });
    b.onFailure();
    t = 1000;
    expect(b.tryAcquire()).toBe(true);
    b.onFailure();
    expect(b.state()).toBe('open');
    expect(b.reopensAt()).toBe(2000);
  });

  it('a success in between resets the failure streak', () => {
    const b = new CircuitBreaker({ failureThreshold: 3, openMs: 1000, now: () => 0 });
    b.onFailure();
    b.onFailure();
    b.onSuccess();
    b.onFailure();
    expect(b.state()).toBe('closed');
  });
});

describe("Google's quota errors", () => {
  afterEach(() => vi.unstubAllGlobals());

  /** The error as the SDK raises it for the body Google sends: an array, not an object. */
  async function googleError(quotaId: string, retryDelay: string): Promise<unknown> {
    const body = [
      {
        error: {
          code: 429,
          message: 'You exceeded your current quota, please check your plan and billing details.',
          status: 'RESOURCE_EXHAUSTED',
          details: [
            {
              '@type': 'type.googleapis.com/google.rpc.QuotaFailure',
              violations: [{ quotaId, quotaValue: '20' }],
            },
            { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay },
          ],
        },
      },
    ];
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify(body), { status: 429 }));
    const transport = openAiTransportFactory(
      { id: 'gemini', apiKey: 'fake', baseURL: 'https://gem.test/' } as never,
      { timeoutMs: 1_000 } as never,
    );
    return transport
      .complete({
        model: 'gemini-helium',
        messages: [{ role: 'user', content: 'hi' }],
        maxOutputTokens: 1,
        tokenParam: 'max_tokens',
        timeoutMs: 1_000,
      })
      .catch((e: unknown) => e);
  }

  it('keeps the retry delay and the quota name of an array error body', async () => {
    const e = await googleError('GenerateRequestsPerDayPerProjectPerModel-FreeTier', '26278s');
    expect(retryAfterMs(e)).toBe(26_278_000);
    expect(isDailyQuota(e)).toBe(true);
  });

  it('tells a per-minute quota from a daily one', async () => {
    const e = await googleError('GenerateRequestsPerMinutePerProjectPerModel-FreeTier', '34s');
    expect(retryAfterMs(e)).toBe(34_000);
    expect(isDailyQuota(e)).toBe(false);
  });

  it("reads Groq's daily limit from its wording, and does not retry a daily quota", async () => {
    const e = Object.assign(err(429, 'Rate limit reached on requests per day (RPD): Limit 100'), {
      headers: new Headers({ 'retry-after': '2' }),
    });
    expect(isDailyQuota(e)).toBe(true);
    const run = vi.fn().mockRejectedValue(e);
    await expect(withRetry(run, { maxRetries: 3, sleep: async () => {} })).rejects.toBe(e);
    expect(run).toHaveBeenCalledTimes(1);
  });
});
