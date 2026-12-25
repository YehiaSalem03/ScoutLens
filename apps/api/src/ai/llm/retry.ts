/**
 * Retry policy: retry what can recover, fail fast on what cannot.
 *
 * Design position: an invalid key, a model the account cannot use or a malformed request
 * fails identically every time, so retrying only delays the degrade-to-deterministic path
 * that is the whole point of the layer. 429 and 5xx (and connection errors, which carry no
 * status) are retried with exponential backoff. The SDK's own retries are off (maxRetries 0)
 * so the two loops never multiply (skill references/llm-config.md). A spent daily quota is not
 * retried either: the caller rests that key and model until the time the provider gives.
 */
import { TUNABLES } from '@scoutlens/shared';

/** 413 added to the skill's list: a prompt over the provider's size limit never shrinks by retrying. */
export const NON_RETRYABLE_STATUS: ReadonlySet<number> = new Set([400, 401, 403, 404, 413, 422]);
export const NON_RETRYABLE_MARKERS: readonly string[] = [
  'invalid_api_key',
  'incorrect api key',
  'authentication',
  'model_not_found',
  'does not exist or you do not have access',
  'insufficient_quota',
];

export interface ErrorLike {
  status?: number;
  message?: string;
  headers?: unknown;
}

function asErrorLike(err: unknown): ErrorLike {
  if (typeof err === 'object' && err !== null) return err as ErrorLike;
  return { message: String(err) };
}

export function isRetryable(err: unknown): boolean {
  const { status, message } = asErrorLike(err);
  if (status !== undefined && NON_RETRYABLE_STATUS.has(status)) return false;
  const text = (message ?? '').toLowerCase();
  if (NON_RETRYABLE_MARKERS.some((m) => text.includes(m))) return false;
  return true;
}

/** A 429 the provider will lift by itself (a rate limit), as opposed to a used-up quota. */
export function isRateLimited(err: unknown): boolean {
  return asErrorLike(err).status === 429 && isRetryable(err);
}

function header(headers: unknown, name: string): string | null {
  if (!headers || typeof headers !== 'object') return null;
  if (typeof (headers as Headers).get === 'function') return (headers as Headers).get(name);
  const value = (headers as Record<string, unknown>)[name];
  return typeof value === 'string' ? value : null;
}

/** One entry of a Google error's `details`: `QuotaFailure` names the quota, `RetryInfo` the wait. */
interface ErrorDetail {
  '@type'?: string;
  retryDelay?: string;
  violations?: Array<{ quotaId?: string }>;
}

function detailsOf(err: unknown): ErrorDetail[] {
  const body = (err as { error?: { details?: unknown } } | null)?.error;
  return Array.isArray(body?.details) ? (body.details as ErrorDetail[]) : [];
}

/** A 429 for a per-day quota: it will not lift with the next minute. */
export function isDailyQuota(err: unknown): boolean {
  const { status, message } = asErrorLike(err);
  if (status !== 429) return false;
  const byId = detailsOf(err).some((d) =>
    d.violations?.some((v) => v.quotaId?.includes('PerDay')),
  );
  return byId || /per day|\((?:RPD|TPD)\)/i.test(message ?? '');
}

/** Parses Groq's "try again in 1m2.5s" / "in 25.38s" / "in 520ms" wording, and Gemini's `"retryDelay": "34s"`. */
function waitFromMessage(message: string): number | null {
  const gemini = /"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/.exec(message);
  if (gemini?.[1]) return Number(gemini[1]) * 1_000;
  const m = /try again in ((?:\d+(?:\.\d+)?(?:h|ms|m|s))+)/i.exec(message);
  if (!m?.[1]) return null;
  let ms = 0;
  for (const [, n, unit] of m[1].matchAll(/(\d+(?:\.\d+)?)(h|ms|m|s)/g)) {
    ms +=
      Number(n) *
      ({ h: 3_600_000, m: 60_000, s: 1_000, ms: 1 } as Record<string, number>)[unit as string]!;
  }
  return ms;
}

/**
 * How long a rate-limited provider asked us to wait, in ms: Google's `RetryInfo`, else the
 * `retry-after-ms` or `retry-after` header, else the wait named in the error text. Null when the
 * error is not a rate limit or names no wait.
 */
export function retryAfterMs(err: unknown): number | null {
  if (!isRateLimited(err)) return null;
  const { headers, message } = asErrorLike(err);
  const delay = detailsOf(err).find((d) => d['@type']?.endsWith('RetryInfo'))?.retryDelay;
  const stated = delay === undefined ? NaN : parseFloat(delay);
  if (Number.isFinite(stated)) return stated * 1_000;
  const ms = Number(header(headers, 'retry-after-ms'));
  if (header(headers, 'retry-after-ms') !== null && Number.isFinite(ms)) return ms;
  const secs = Number(header(headers, 'retry-after'));
  if (header(headers, 'retry-after') !== null && Number.isFinite(secs)) return secs * 1_000;
  return waitFromMessage(message ?? '');
}

export function backoffMs(attempt: number): number {
  const { value: base } = TUNABLES.ai.retryBackoffBaseMs;
  const { value: cap } = TUNABLES.ai.retryBackoffCapMs;
  return Math.min(cap, base * 2 ** attempt);
}

export interface RetryOptions {
  /** Retries after the first try (total attempts = maxRetries + 1). */
  maxRetries: number;
  sleep: (ms: number) => Promise<void>;
  /**
   * Lets the caller swap a parameter the model rejected (max_tokens vs max_completion_tokens,
   * reasoning_effort) and retry at once, once per distinct fix. Return true to retry without backoff.
   */
  adapt?: (err: unknown) => boolean;
  /** Most total time to spend waiting out rate limits; default the tunable. 0 = never wait, fail at once. */
  rateLimitWaitMaxMs?: number;
}

export async function withRetry<T>(
  run: (attempt: number) => Promise<T>,
  opts: RetryOptions,
): Promise<{ value: T; attempts: number }> {
  let attempt = 0;
  let rateLimitWaited = 0;
  const rateLimitWaitMax = opts.rateLimitWaitMaxMs ?? TUNABLES.ai.rateLimitWaitMaxMs.value;
  for (;;) {
    try {
      return { value: await run(attempt), attempts: attempt + 1 };
    } catch (err) {
      if (opts.adapt?.(err)) {
        attempt += 1;
        continue;
      }
      if (!isRetryable(err) || isDailyQuota(err) || attempt >= opts.maxRetries) throw err;
      // A rate limit says when it lifts: wait that long (plus a margin) instead of retrying into it,
      // unless the wait would hold the request too long (a daily limit), which fails now.
      const asked = retryAfterMs(err);
      if (asked !== null) {
        const wait = Math.max(asked + 250, backoffMs(attempt));
        if (rateLimitWaited + wait > rateLimitWaitMax) throw err;
        rateLimitWaited += wait;
        await opts.sleep(wait);
        attempt += 1;
        continue;
      }
      await opts.sleep(backoffMs(attempt));
      attempt += 1;
    }
  }
}
