/**
 * Free-tier limits of each model, per API key.
 *
 * Design position: limits belong to a lane (one key with one model), because one spent model must
 * not block its key for the others. They live here, not in the shared tunables, because editing
 * that file changes the data version. `LLM_MODEL_LIMITS` overrides any of them per deployment.
 */

export interface Tuned<T> {
  value: T;
  /** Where the number comes from, so a later reader knows how far to trust it. */
  provenance: string;
}

export interface RequestLimit {
  perMinute: number;
  perDay: number;
}

const MEASURED =
  'Free-tier reading for one project, 25 Dec 2026 (trial runs). Google shows the real figure per project in AI Studio. ADR 0011.';

/** Keyed `provider:model`; a key also covers model ids that start with it (gpt-oss-20b and 120b). */
export const LANE_LIMITS: Readonly<Record<string, Tuned<RequestLimit>>> = {
  'gemini:gemini-helium': { value: { perMinute: 5, perDay: 20 }, provenance: MEASURED },
  'gemini:gemini-4-hydrogen': { value: { perMinute: 5, perDay: 20 }, provenance: MEASURED },
  'gemini:gemini-3.8-flash': { value: { perMinute: 5, perDay: 20 }, provenance: MEASURED },
  'gemini:gemini-3.5-flash-lite': {
    value: { perMinute: 15, perDay: 500 },
    provenance:
      'Third-party reading of the Flash-Lite free tier, not confirmed by Google. ADR 0011.',
  },
  'groq:qwen/qwen3.8-27b': {
    value: { perMinute: 10, perDay: 100 },
    provenance: "Groq's free-plan page showed 100 requests a day on 23 Dec 2026. ADR 0011.",
  },
  'groq:openai/gpt-oss': {
    value: { perMinute: 10, perDay: 100 },
    provenance: "Groq's free-plan page showed 100 requests a day on 23 Dec 2026. ADR 0011.",
  },
};

/** The table's limit for a model, by longest matching key; null for a model it does not list. */
export function laneDefault(provider: string, model: string): RequestLimit | null {
  const id = `${provider}:${model}`;
  const key = Object.keys(LANE_LIMITS)
    .filter((k) => id.startsWith(k))
    .sort((a, b) => b.length - a.length)[0];
  return key === undefined ? null : (LANE_LIMITS[key] as Tuned<RequestLimit>).value;
}
