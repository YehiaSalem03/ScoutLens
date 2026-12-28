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

const SAVED = 'Scout Desk rebuild, 25 Dec 2026 (.plan/PLAN.md, Phase 5): ';

/** The strongest models, kept for hard questions because their day is short. */
export const HARD_MODELS: Tuned<readonly string[]> = {
  value: ['gemini-helium', 'gemini-4-hydrogen'],
  provenance:
    'About 50 to 55 on the Artificial Analysis index v5 at their highest thinking, read 28 Dec 2026, against 22 for 3.8 Flash at low. ADR 0011.',
};

/** The strong model of a medium question, so the other two last the day for hard ones. */
export const MEDIUM_MODEL: Tuned<string> = {
  value: 'gemini-3.8-flash',
  provenance:
    'Third in the write list, so its 20 requests a day per key went unused: it wrote none of about 300 live answers (25 Dec 2026). Its own answers are not yet compared.',
};

/**
 * The models whose answer is kept as it is. A saved answer from any other model is asked again once
 * one of these is free.
 */
export const STRONG_MODELS: Tuned<readonly string[]> = {
  value: [...HARD_MODELS.value, MEDIUM_MODEL.value],
  provenance: 'The three strong models of the write list (.plan/PLAN.md, Phase 1). ADR 0011.',
};

/** Bounds of the chat, beside the ones the shared tunables already hold. */
export const CHAT_LIMITS = {
  toolCallsPerRound: {
    value: 5,
    provenance: `${DESIGN}comparing three players needs three reports, with room for a ranking.`,
  },
  lookupAttemptMs: {
    value: 10_000,
    provenance:
      'Flash-Lite answers a lookup in about 1 s and writes in 1 to 5 s; a request that hung made whole turns take 50 s (25 Dec 2026).',
  },
  lookupMaxOutputTokens: {
    value: 1_200,
    provenance: `${DESIGN}five tool calls with their arguments fit, with room for some thinking.`,
  },
  writeMaxOutputTokens: {
    value: 2_500,
    provenance: `${DESIGN}a strong model's thinking and a 1,200 character answer fit.`,
  },
  writeModelMs: {
    value: 20_000,
    provenance:
      'Helium answered in 4 to 12 s when quiet and took 20 to 80 s when Google was overloaded (25 Dec 2026), so an answer later than this is unlikely to come in time.',
  },
  writeTotalMs: {
    value: 45_000,
    provenance: `${DESIGN}a first draft and its retry together, before the backup models take over.`,
  },
  writeMinMs: {
    value: 10_000,
    provenance: `${DESIGN}with less time a strong model would only be cut off, so a backup model writes.`,
  },
  backupModelMs: {
    value: 10_000,
    provenance:
      'Qwen on Groq wrote 2,168 tokens in 4.8 s (28 Dec 2026), so the longest reply allowed takes about 8 s.',
  },
  backupMaxOutputTokens: {
    value: 3_500,
    provenance:
      'Qwen spent 1,962 tokens thinking and 206 on the answer to a comparison (28 Dec 2026), too near the 2,500 of the strong models.',
  },
  backupBudgetMs: {
    value: 20_000,
    provenance: 'Two backup models at 10 s each: Qwen on Groq, then Flash-Lite (28 Dec 2026).',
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
  savedAnswers: {
    value: 4_000,
    provenance: `${SAVED}about 15 MB a data version: the 1,900 prepared answers and as many again.`,
  },
  savedPerMin: {
    value: 20,
    provenance: `${SAVED}a saved answer makes no model call, so a reader may press the suggested questions one after another. Kept out of the shared tunables, which are part of the data version.`,
  },
  savedPauseMinMs: {
    value: 2_000,
    provenance: `${SAVED}a saved answer comes at the pace of a quick live one, not all at once.`,
  },
  savedPauseMaxMs: {
    value: 5_000,
    provenance: `${SAVED}the longest wait worth having for an answer that is already there.`,
  },
  warmStrongReserve: {
    value: 5,
    provenance: `${SAVED}preparing starters leaves each key this many strong requests for questions asked today.`,
  },
  warmWaitMs: {
    value: 5_000,
    provenance: `${SAVED}a strong model's window is 5 requests a minute, so this is checked often enough.`,
  },
  warmWaitMaxMs: {
    value: 10 * 60_000,
    provenance: `${SAVED}past this the strong models are overloaded, and the run is better left for later.`,
  },
  warmRetryMs: {
    value: 60_000,
    provenance: `${SAVED}a per-minute limit lifts after a minute.`,
  },
  evalParallel: {
    value: 6,
    provenance: `${SAVED}six conversations at once stay inside the lookup model's per-minute limit.`,
  },
  warmAttempts: {
    value: 3,
    provenance: `${SAVED}three tries a minute apart outlast a rate limit; more means something is down.`,
  },
} as const satisfies Record<string, Tuned<number>>;
