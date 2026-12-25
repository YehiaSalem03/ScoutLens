/**
 * Which day a provider's daily quota belongs to.
 *
 * Design position: Google resets Gemini quotas at midnight Pacific time and Groq counts UTC days.
 * The zone rules come from Intl, so a clock change needs no code here.
 */
import type { ProviderId } from './types';

const ZONES: Record<ProviderId, string> = { gemini: 'America/Los_Angeles', groq: 'UTC' };

const formats = new Map<ProviderId, Intl.DateTimeFormat>();

/** `YYYY-MM-DD` of `at` in the provider's quota zone. */
export function dayKey(provider: ProviderId, at: Date): string {
  let format = formats.get(provider);
  if (!format) {
    // en-CA writes dates as YYYY-MM-DD.
    format = new Intl.DateTimeFormat('en-CA', {
      timeZone: ZONES[provider],
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    formats.set(provider, format);
  }
  return format.format(at);
}

/** Epoch ms at which the provider's current quota day ends. */
export function nextDayStart(provider: ProviderId, now: number): number {
  const today = dayKey(provider, new Date(now));
  // Every zone here is a whole number of hours from UTC, and a day is at most 25 hours long.
  const hour = 3_600_000;
  let at = Math.floor(now / hour) * hour + hour;
  while (dayKey(provider, new Date(at)) === today) at += hour;
  return at;
}
