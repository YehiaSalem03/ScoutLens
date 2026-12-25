/**
 * Limits of the AI layer: the free-tier limits of each model per API key, and the bounds of one
 * chat turn.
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

const DESIGN = 'Scout Desk rebuild, 25 Dec 2026 (.plan/PLAN.md, Phase 4): ';

/** Bounds of one chat turn, beside the ones the shared tunables already hold. */
export const CHAT_LIMITS = {
  toolCallsPerRound: {
    value: 5,
    provenance: `${DESIGN}comparing three players needs three reports, with room for a ranking.`,
  },
  lookupMaxOutputTokens: {
    value: 1_200,
    provenance: `${DESIGN}five tool calls with their arguments fit, with room for some thinking.`,
  },
  writeMaxOutputTokens: {
    value: 2_500,
    provenance: `${DESIGN}a strong model's thinking and a 1,200 character answer fit.`,
  },
  writeBudgetMs: {
    value: 20_000,
    provenance:
      'Helium answered in 4 to 12 s when quiet and took 20 to 80 s when Google was overloaded (25 Dec 2026).',
  },
  writeTotalMs: {
    value: 32_000,
    provenance: `${DESIGN}a first draft and its retry together, before the light model takes over.`,
  },
  writeMinMs: {
    value: 6_000,
    provenance: `${DESIGN}a retry with less time than this would only be cut off.`,
  },
  answerMaxChars: {
    value: 1_200,
    provenance: `${DESIGN}a verdict and four points read at a glance in the docked panel.`,
  },
  toolResultMaxChars: {
    value: 6_000,
    provenance: `${DESIGN}a team report, the longest result, is about 4,700 characters.`,
  },
  evidenceMaxChars: {
    value: 16_000,
    provenance: `${DESIGN}about 4,000 tokens, under Groq Qwen's 7,000 input tokens a minute.`,
  },
  builtFollowUps: {
    value: 2,
    provenance: `${DESIGN}the writer's own question comes first, then two built by code.`,
  },
  caveats: {
    value: 2,
    provenance: `${DESIGN}more than two notes under an answer go unread.`,
  },
} as const satisfies Record<string, Tuned<number>>;
