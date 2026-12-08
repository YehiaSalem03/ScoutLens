import { describe, expect, it, vi } from 'vitest';
import { CircuitBreaker } from './circuit-breaker';
import { backoffMs, isRetryable, withRetry } from './retry';

const err = (status: number | undefined, message = 'x') =>
  Object.assign(new Error(message), { status });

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
