/**
 * The API writes the sentence a visitor should read when it refuses a request for going over a
 * limit (which limit, and when to come back). The screens show that instead of guessing.
 */
import { ApiError } from '@/lib/api';

/** True when the API refused the request because a limit was reached. */
export function isLimit(error: unknown): boolean {
  return error instanceof ApiError && error.status === 429;
}

/** The API's own sentence for a 429, or null for any other failure or a body without one. */
export function limitMessage(error: unknown): string | null {
  if (!(error instanceof ApiError) || error.status !== 429) return null;
  try {
    const body = JSON.parse(error.message) as { message?: unknown } | null;
    return typeof body?.message === 'string' ? body.message : null;
  } catch {
    return null;
  }
}
