/**
 * Retry policy: retry what can recover, fail fast on what cannot.
 *
 * Design position: an invalid key, a model the account cannot use or a malformed request
 * fails identically every time, so retrying only delays the degrade-to-deterministic path
 * that is the whole point of the layer. 429 and 5xx (and connection errors, which carry no
 * status) are retried with exponential backoff. The SDK's own retries are off (maxRetries 0)
 * so the two loops never multiply (skill references/llm-config.md).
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
}

export async function withRetry<T>(
  run: (attempt: number) => Promise<T>,
  opts: RetryOptions,
): Promise<{ value: T; attempts: number }> {
  let attempt = 0;
  for (;;) {
    try {
      return { value: await run(attempt), attempts: attempt + 1 };
    } catch (err) {
      if (opts.adapt?.(err)) {
        attempt += 1;
        continue;
      }
      if (!isRetryable(err) || attempt >= opts.maxRetries) throw err;
      await opts.sleep(backoffMs(attempt));
      attempt += 1;
    }
  }
}
