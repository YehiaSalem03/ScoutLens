/**
 * Usage ledger and budget gate.
 *
 * Design position: every provider call appends one JSONL line in the skill's format
 * (`data/llm_logs/llm_usage.jsonl`) so "what does this cost" has a checkable answer. Day
 * counters are seeded from that file at start-up, so a restart cannot reset the day's budget
 * to zero. The gate counts requests and tokens against a fraction (80%) of each provider's
 * free limits and, when set, USD (PLAN D13: free models cost $0, so USD alone never trips).
 * If the ledger directory is not writable (Cloud Run, or the API's read-only data mount) it
 * keeps in-memory counters and writes the same lines to stdout. A recording failure never
 * breaks the call path. The day is UTC.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { LlmUnavailableError, type LlmKind, type ProviderId } from './types';

export interface ProviderLimit {
  requestsPerDay: number;
  tokensPerDay: number;
}

export interface LedgerOptions {
  /** Directory for llm_usage.jsonl; null = no files (stdout only). */
  dir: string | null;
  limits: Record<ProviderId, ProviderLimit>;
  /** Fraction of each limit at which calls stop (0.8). */
  stopFraction: number;
  /** USD per day ceiling; 0 or undefined = unlimited. */
  dailyBudgetUsd?: number;
  now?: () => Date;
  /** Where lines go when files are unavailable. */
  stdout?: (line: string) => void;
  warn?: (message: string) => void;
}

export interface RecordInput {
  kind: LlmKind;
  provider: ProviderId;
  model: string;
  priced: boolean;
  freeTier: boolean;
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens: number;
  costInputUsd: number;
  costOutputUsd: number;
  costUsd: number;
  rates: { input_per_1m: number; output_per_1m: number };
}

export interface ProviderDay {
  requests: number;
  tokens: number;
}

export interface UsageSnapshot {
  day: string;
  calls: number;
  tokens: number;
  spendUsd: number;
  budgetUsd: number | null;
  persistence: 'file' | 'stdout';
  providers: Record<
    ProviderId,
    ProviderDay & ProviderLimit & { requestStop: number; tokenStop: number }
  >;
}

const PROVIDERS: ProviderId[] = ['groq', 'gemini'];
const FILE = 'llm_usage.jsonl';
const ROLLUP = 'llm_usage_daily.json';

export class UsageLedger {
  private day: string;
  private perProvider: Record<ProviderId, ProviderDay> = emptyDay();
  private calls = 0;
  private spendUsd = 0;
  private mode: 'file' | 'stdout';
  private readonly now: () => Date;
  private readonly stdout: (line: string) => void;
  private readonly warn: (message: string) => void;

  constructor(private readonly opts: LedgerOptions) {
    this.now = opts.now ?? (() => new Date());
    this.stdout = opts.stdout ?? ((line) => process.stdout.write(`${line}\n`));
    this.warn = opts.warn ?? (() => undefined);
    this.day = this.dayKey();
    this.mode = opts.dir ? 'file' : 'stdout';
    this.seed();
  }

  private dayKey(): string {
    return this.now().toISOString().slice(0, 10);
  }

  private rollDay(): void {
    const today = this.dayKey();
    if (today === this.day) return;
    this.day = today;
    this.perProvider = emptyDay();
    this.calls = 0;
    this.spendUsd = 0;
  }

  /** Rebuilds today's counters from the file; a corrupt line is skipped, never fatal. */
  private seed(): void {
    if (!this.opts.dir) return;
    const path = join(this.opts.dir, FILE);
    try {
      if (!existsSync(path)) return;
      for (const line of readFileSync(path, 'utf8').split('\n')) {
        if (!line.trim()) continue;
        try {
          const row = JSON.parse(line) as Record<string, unknown>;
          if (typeof row['ts'] !== 'string' || !row['ts'].startsWith(this.day)) continue;
          const provider = row['provider'];
          if (provider !== 'groq' && provider !== 'gemini') continue;
          this.perProvider[provider].requests += 1;
          this.perProvider[provider].tokens += num(row['input_tokens']) + num(row['output_tokens']);
          this.calls += 1;
          this.spendUsd += num(row['cost_usd']);
        } catch {
          // skip a line truncated by a crash
        }
      }
    } catch (e) {
      this.warn(`LLM ledger could not be read, counters start at zero: ${(e as Error).message}`);
    }
  }

  /** Throws LlmUnavailableError('budget') when one more call would pass the stop line. */
  checkBudget(provider: ProviderId, estimatedTokens = 0): void {
    this.rollDay();
    const limit = this.opts.limits[provider];
    const used = this.perProvider[provider];
    const requestStop = Math.floor(limit.requestsPerDay * this.opts.stopFraction);
    const tokenStop = Math.floor(limit.tokensPerDay * this.opts.stopFraction);
    if (used.requests + 1 > requestStop) {
      throw new LlmUnavailableError(
        `Daily AI request budget reached for ${provider} (${used.requests}/${requestStop}).`,
        'budget',
      );
    }
    if (used.tokens + estimatedTokens > tokenStop) {
      throw new LlmUnavailableError(
        `Daily AI token budget reached for ${provider} (${used.tokens}/${tokenStop}).`,
        'budget',
      );
    }
    const usd = this.opts.dailyBudgetUsd ?? 0;
    if (usd > 0 && this.spendUsd >= usd) {
      throw new LlmUnavailableError(`Daily AI spend ceiling of $${usd} reached.`, 'budget');
    }
  }

  /** True when the provider has headroom (used by /ai/status; same rule as checkBudget). */
  hasBudget(provider: ProviderId): boolean {
    try {
      this.checkBudget(provider);
      return true;
    } catch {
      return false;
    }
  }

  /** Appends one line. Never throws: a ledger failure must not fail the user's request. */
  record(input: RecordInput): void {
    try {
      this.rollDay();
      const day = this.perProvider[input.provider];
      day.requests += 1;
      day.tokens += input.inputTokens + input.outputTokens;
      this.calls += 1;
      this.spendUsd = Math.round((this.spendUsd + input.costUsd) * 1e6) / 1e6;
      const line = JSON.stringify({
        ts: this.now().toISOString(),
        kind: input.kind,
        provider: input.provider,
        model: input.model,
        priced: input.priced,
        free_tier: input.freeTier,
        input_tokens: input.inputTokens,
        output_tokens: input.outputTokens,
        cached_input_tokens: input.cachedInputTokens,
        cost_input_usd: input.costInputUsd,
        cost_output_usd: input.costOutputUsd,
        cost_usd: input.costUsd,
        day_spend_usd: this.spendUsd,
        day_calls: this.calls,
        day_provider_requests: day.requests,
        day_provider_tokens: day.tokens,
        rates: input.rates,
      });
      this.write(line);
    } catch (e) {
      this.warn(`LLM ledger record failed: ${(e as Error).message}`);
    }
  }

  private write(line: string): void {
    if (this.mode === 'file' && this.opts.dir) {
      try {
        mkdirSync(this.opts.dir, { recursive: true });
        appendFileSync(join(this.opts.dir, FILE), `${line}\n`, 'utf8');
        this.writeRollup();
        return;
      } catch (e) {
        this.mode = 'stdout';
        this.warn(`LLM ledger directory not writable, logging to stdout: ${(e as Error).message}`);
      }
    }
    this.stdout(line);
  }

  private writeRollup(): void {
    if (!this.opts.dir) return;
    try {
      writeFileSync(join(this.opts.dir, ROLLUP), JSON.stringify(this.snapshot()), 'utf8');
    } catch {
      // the JSONL is the record; the rollup is a convenience
    }
  }

  snapshot(): UsageSnapshot {
    this.rollDay();
    const providers = {} as UsageSnapshot['providers'];
    let tokens = 0;
    for (const p of PROVIDERS) {
      const limit = this.opts.limits[p];
      providers[p] = {
        ...this.perProvider[p],
        ...limit,
        requestStop: Math.floor(limit.requestsPerDay * this.opts.stopFraction),
        tokenStop: Math.floor(limit.tokensPerDay * this.opts.stopFraction),
      };
      tokens += this.perProvider[p].tokens;
    }
    const usd = this.opts.dailyBudgetUsd ?? 0;
    return {
      day: this.day,
      calls: this.calls,
      tokens,
      spendUsd: this.spendUsd,
      budgetUsd: usd > 0 ? usd : null,
      persistence: this.mode,
      providers,
    };
  }
}

function emptyDay(): Record<ProviderId, ProviderDay> {
  return { groq: { requests: 0, tokens: 0 }, gemini: { requests: 0, tokens: 0 } };
}

function num(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}
