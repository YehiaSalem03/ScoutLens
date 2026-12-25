/**
 * USD price table and cost estimator.
 *
 * Design position: the budget gate and the ledger read prices only from here (no live
 * scrape), so a price change is one reviewed line. The models in use are free-tier, so their
 * rates are 0 with `freeTier: true`: a USD budget never trips on them, which is why the
 * gate also counts requests and tokens (PLAN D13). The ledger line stays identical to the
 * paid-model format (`cost_usd: 0`, `priced: true`) so a later switch to paid needs no
 * schema change. Failure prevented: an unknown model silently costing "0" and hiding spend.
 */

export interface ModelPrice {
  /** USD per 1M uncached input tokens. */
  input: number;
  /** USD per 1M output tokens. */
  output: number;
  /** USD per 1M cached input tokens (defaults to `input`). */
  cachedInput?: number;
  /** Free-tier model: priced at 0 on purpose, limits enforced by request/token budget. */
  freeTier?: boolean;
}

export type PriceTable = Readonly<Record<string, ModelPrice>>;

/** Keys are matched by longest prefix, so a dated snapshot prices as its base model. */
export const PRICES: PriceTable = {
  'openai/gpt-oss-20b': { input: 0, output: 0, freeTier: true },
  'openai/gpt-oss-120b': { input: 0, output: 0, freeTier: true },
  'qwen/qwen3.8-27b': { input: 0, output: 0, freeTier: true },
  'gemini-helium': { input: 0, output: 0, freeTier: true },
  'gemini-4-hydrogen': { input: 0, output: 0, freeTier: true },
  'gemini-3.8-flash': { input: 0, output: 0, freeTier: true },
  'gemini-3.5-flash-lite': { input: 0, output: 0, freeTier: true },
  'gemini-3.1-flash-lite': { input: 0, output: 0, freeTier: true },
  'gemini-2.5-flash-lite': { input: 0, output: 0, freeTier: true },
};

/**
 * Gemini on a billed key (LLM_GEMINI_PAID). aistudio.google.com/docs/pricing, read 23 Dec 2026.
 * A model missing here cannot be used on a paid key (config/env.ts refuses to boot).
 */
export const PAID_GEMINI_PRICES: PriceTable = {
  'gemini-3.5-flash-lite': { input: 0.3, cachedInput: 0.03, output: 2.5 },
};

export const PAID_GEMINI_TABLE: PriceTable = { ...PRICES, ...PAID_GEMINI_PRICES };

export interface CostEstimate {
  priced: boolean;
  freeTier: boolean;
  costInputUsd: number;
  costOutputUsd: number;
  costUsd: number;
  rates: { input_per_1m: number; output_per_1m: number };
}

/** Longest-prefix lookup; undefined for an unknown model. */
export function resolvePrice(model: string, table: PriceTable = PRICES): ModelPrice | undefined {
  const key = Object.keys(table)
    .filter((k) => model.startsWith(k))
    .sort((a, b) => b.length - a.length)[0];
  return key === undefined ? undefined : table[key];
}

const round6 = (n: number): number => Math.round(n * 1e6) / 1e6;

/**
 * Unknown model: tokens still get recorded by the ledger, cost fields are 0 with
 * `priced: false`, and `onUnknownModel` lets the caller log a warning naming the model.
 */
export function estimateCost(
  model: string,
  usage: { inputTokens: number; outputTokens: number; cachedInputTokens?: number },
  table: PriceTable = PRICES,
  onUnknownModel?: (model: string) => void,
): CostEstimate {
  const price = resolvePrice(model, table);
  if (!price) {
    onUnknownModel?.(model);
    return {
      priced: false,
      freeTier: false,
      costInputUsd: 0,
      costOutputUsd: 0,
      costUsd: 0,
      rates: { input_per_1m: 0, output_per_1m: 0 },
    };
  }
  const cached = Math.min(usage.cachedInputTokens ?? 0, usage.inputTokens);
  const uncached = usage.inputTokens - cached;
  const costInputUsd = round6(
    (uncached * price.input + cached * (price.cachedInput ?? price.input)) / 1e6,
  );
  const costOutputUsd = round6((usage.outputTokens * price.output) / 1e6);
  return {
    priced: true,
    freeTier: price.freeTier === true,
    costInputUsd,
    costOutputUsd,
    costUsd: round6(costInputUsd + costOutputUsd),
    rates: { input_per_1m: price.input, output_per_1m: price.output },
  };
}
