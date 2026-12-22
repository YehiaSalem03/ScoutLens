/**
 * Usage ledger and budget gate.
 *
 * Design position: every provider call appends one JSONL line in the skill's format
 * (`data/llm_logs/llm_usage.jsonl`) so "what does this cost" has a checkable answer. The day's
 * counters are derived from that append-only file, never held as private state: before every
 * check and after every write the ledger reads the lines it has not yet seen, its own and those
 * other processes (the API, an eval run) appended meanwhile. A short O_APPEND line is written
 * atomically, so several writers need no lock, and a restart cannot reset the day. The rollup
 * file is rewritten by temp file and rename, always from those derived counters.
 * Counters are kept per key slot ("groq", "gemini#2"). The gate counts requests per slot
 * against a fraction (80%) of the provider's free daily limit, tokens only when a token limit is
 * set (Google meters requests, not tokens per day), and, when set, USD (PLAN D13: free models
 * cost $0, so USD alone never trips). If the ledger directory is not writable (Cloud Run, or
 * the API's read-only data mount) it keeps in-memory counters and writes the same lines to
 * stdout. A recording failure never breaks the call path. The day is UTC.
 */
import {
  appendFileSync,
  closeSync,
  mkdirSync,
  openSync,
  readSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import {
  BUDGET_REASON,
  LlmUnavailableError,
  providerOfSlot,
  type LlmKind,
  type ProviderId,
} from './types';

export interface ProviderLimit {
  requestsPerDay: number;
  /** null = no token gate (Gemini: Google meters requests per day, not tokens). */
  tokensPerDay: number | null;
}

export interface LedgerOptions {
  /** Directory for llm_usage.jsonl; null = no files (stdout only). */
  dir: string | null;
  /** Daily limits per key slot of each provider. */
  limits: Record<ProviderId, ProviderLimit>;
  /** Configured key slots, so a snapshot lists keys that have not been used yet. */
  slots?: readonly string[];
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
  /** Key slot ("gemini#2"); defaults to the provider id. A slot never holds the key itself. */
  slot?: string;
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

export interface SlotStatus extends ProviderDay {
  requestStop: number;
  tokenStop: number | null;
}

export interface UsageSnapshot {
  day: string;
  calls: number;
  tokens: number;
  spendUsd: number;
  budgetUsd: number | null;
  persistence: 'file' | 'stdout';
  /** Per provider, summed over its key slots; the stops scale with the number of slots. */
  providers: Record<ProviderId, ProviderDay & ProviderLimit & SlotStatus>;
  /** Per key slot, against one key's limit. */
  slots: Record<string, SlotStatus>;
}

const PROVIDERS: ProviderId[] = ['groq', 'gemini'];
const FILE = 'llm_usage.jsonl';
const ROLLUP = 'llm_usage_daily.json';

export class UsageLedger {
  private day: string;
  private perSlot = new Map<string, ProviderDay>();
  private calls = 0;
  private spendUsd = 0;
  private mode: 'file' | 'stdout';
  /** Bytes of the JSONL already folded into the counters. */
  private offset = 0;
  private syncWarned = false;
  private readonly now: () => Date;
  private readonly stdout: (line: string) => void;
  private readonly warn: (message: string) => void;

  constructor(private readonly opts: LedgerOptions) {
    this.now = opts.now ?? (() => new Date());
    this.stdout = opts.stdout ?? ((line) => process.stdout.write(`${line}\n`));
    this.warn = opts.warn ?? (() => undefined);
    this.day = this.dayKey();
    this.mode = opts.dir ? 'file' : 'stdout';
    this.sync();
  }

  private dayKey(): string {
    return this.now().toISOString().slice(0, 10);
  }

  private rollDay(): void {
    const today = this.dayKey();
    if (today === this.day) return;
    this.day = today;
    this.resetCounters();
  }

  private resetCounters(): void {
    this.perSlot = new Map();
    this.calls = 0;
    this.spendUsd = 0;
  }

  private slotDay(slot: string): ProviderDay {
    let d = this.perSlot.get(slot);
    if (!d) {
      d = { requests: 0, tokens: 0 };
      this.perSlot.set(slot, d);
    }
    return d;
  }

  /** Folds one ledger row into today's counters; a row of another day or a corrupt one is skipped. */
  private apply(row: Record<string, unknown>): void {
    if (typeof row['ts'] !== 'string' || !row['ts'].startsWith(this.day)) return;
    const provider = row['provider'];
    if (provider !== 'groq' && provider !== 'gemini') return;
    const slot = typeof row['slot'] === 'string' && row['slot'] !== '' ? row['slot'] : provider;
    const d = this.slotDay(slot);
    d.requests += 1;
    d.tokens += num(row['input_tokens']) + num(row['output_tokens']);
    this.calls += 1;
    this.spendUsd = Math.round((this.spendUsd + num(row['cost_usd'])) * 1e6) / 1e6;
  }

  /**
   * Reads the lines appended since the last read (by this or any other process) into the
   * counters. Only complete lines count, so a line another writer is mid-way through is picked
   * up on the next call. A shrunken file (rotated by hand) is read again from the start.
   */
  private sync(): void {
    if (this.mode !== 'file' || !this.opts.dir) return;
    const path = join(this.opts.dir, FILE);
    try {
      let size: number;
      try {
        size = statSync(path).size;
      } catch (e) {
        // ENOTDIR (Linux) means a path segment is a file: no ledger, same as ENOENT.
        const code = (e as NodeJS.ErrnoException).code;
        if (code === 'ENOENT' || code === 'ENOTDIR') return;
        throw e;
      }
      if (size < this.offset) {
        this.offset = 0;
        this.resetCounters();
      }
      if (size === this.offset) return;
      const buf = Buffer.alloc(size - this.offset);
      const fd = openSync(path, 'r');
      let read = 0;
      try {
        read = readSync(fd, buf, 0, buf.length, this.offset);
      } finally {
        closeSync(fd);
      }
      const text = buf.subarray(0, read).toString('utf8');
      const end = text.lastIndexOf('\n');
      if (end < 0) return;
      this.offset += Buffer.byteLength(text.slice(0, end + 1), 'utf8');
      for (const line of text.slice(0, end).split('\n')) {
        if (!line.trim()) continue;
        try {
          this.apply(JSON.parse(line) as Record<string, unknown>);
        } catch {
          // skip a line truncated by a crash
        }
      }
    } catch (e) {
      if (!this.syncWarned) {
        this.syncWarned = true;
        this.warn(`LLM ledger could not be read, counters may be low: ${(e as Error).message}`);
      }
    }
  }

  /** Throws LlmUnavailableError('budget') when one more call would pass the stop line. */
  checkBudget(slot: string, estimatedTokens = 0): void {
    this.rollDay();
    this.sync();
    const limit = this.opts.limits[providerOfSlot(slot)];
    const used = this.slotDay(slot);
    const requestStop = Math.floor(limit.requestsPerDay * this.opts.stopFraction);
    if (used.requests + 1 > requestStop) {
      throw new LlmUnavailableError(
        BUDGET_REASON,
        'budget',
        `Daily AI request budget reached for ${slot} (${used.requests}/${requestStop}).`,
      );
    }
    if (limit.tokensPerDay !== null) {
      const tokenStop = Math.floor(limit.tokensPerDay * this.opts.stopFraction);
      if (used.tokens + estimatedTokens > tokenStop) {
        throw new LlmUnavailableError(
          BUDGET_REASON,
          'budget',
          `Daily AI token budget reached for ${slot} (${used.tokens}/${tokenStop}).`,
        );
      }
    }
    const usd = this.opts.dailyBudgetUsd ?? 0;
    if (usd > 0 && this.spendUsd >= usd) {
      throw new LlmUnavailableError(
        BUDGET_REASON,
        'budget',
        `Daily AI spend ceiling of $${usd} reached.`,
      );
    }
  }

  /** True when the key slot has headroom (used by /ai/status; same rule as checkBudget). */
  hasBudget(slot: string): boolean {
    try {
      this.checkBudget(slot);
      return true;
    } catch {
      return false;
    }
  }

  /** Appends one line. Never throws: a ledger failure must not fail the user's request. */
  record(input: RecordInput): void {
    try {
      this.rollDay();
      this.sync();
      const slot = input.slot ?? input.provider;
      const day = this.slotDay(slot);
      const row = {
        ts: this.now().toISOString(),
        kind: input.kind,
        provider: input.provider,
        slot,
        model: input.model,
        priced: input.priced,
        free_tier: input.freeTier,
        input_tokens: input.inputTokens,
        output_tokens: input.outputTokens,
        cached_input_tokens: input.cachedInputTokens,
        cost_input_usd: input.costInputUsd,
        cost_output_usd: input.costOutputUsd,
        cost_usd: input.costUsd,
        day_spend_usd: Math.round((this.spendUsd + input.costUsd) * 1e6) / 1e6,
        day_calls: this.calls + 1,
        day_provider_requests: day.requests + 1,
        day_provider_tokens: day.tokens + input.inputTokens + input.outputTokens,
        rates: input.rates,
      };
      this.write(row);
    } catch (e) {
      this.warn(`LLM ledger record failed: ${(e as Error).message}`);
    }
  }

  private write(row: Record<string, unknown>): void {
    const line = JSON.stringify(row);
    if (this.mode === 'file' && this.opts.dir) {
      try {
        mkdirSync(this.opts.dir, { recursive: true });
        appendFileSync(join(this.opts.dir, FILE), `${line}\n`, 'utf8');
        this.sync(); // folds in our own line and any other writer's
        this.writeRollup();
        return;
      } catch (e) {
        this.mode = 'stdout';
        this.warn(`LLM ledger directory not writable, logging to stdout: ${(e as Error).message}`);
      }
    }
    this.apply(row);
    this.stdout(line);
  }

  /** Temp file then rename, so a reader never sees half a file and two writers never interleave bytes. */
  private writeRollup(): void {
    if (!this.opts.dir) return;
    const target = join(this.opts.dir, ROLLUP);
    const tmp = `${target}.${process.pid}.tmp`;
    try {
      writeFileSync(tmp, JSON.stringify(this.snapshot()), 'utf8');
      renameSync(tmp, target);
    } catch {
      // the JSONL is the record; the rollup is a convenience
      try {
        unlinkSync(tmp);
      } catch {
        // nothing to clean up
      }
    }
  }

  snapshot(): UsageSnapshot {
    this.rollDay();
    this.sync();
    const configured = this.opts.slots ?? [];
    const slotNames = new Set<string>([...configured, ...this.perSlot.keys()]);
    const stopOf = (provider: ProviderId, scale: number): { r: number; t: number | null } => {
      const limit = this.opts.limits[provider];
      return {
        r: Math.floor(limit.requestsPerDay * this.opts.stopFraction) * scale,
        t:
          limit.tokensPerDay === null
            ? null
            : Math.floor(limit.tokensPerDay * this.opts.stopFraction) * scale,
      };
    };
    const slots: UsageSnapshot['slots'] = {};
    for (const name of slotNames) {
      const stop = stopOf(providerOfSlot(name), 1);
      slots[name] = { ...this.slotDay(name), requestStop: stop.r, tokenStop: stop.t };
    }
    const providers = {} as UsageSnapshot['providers'];
    let tokens = 0;
    for (const p of PROVIDERS) {
      const mine = [...slotNames].filter((n) => providerOfSlot(n) === p);
      const keys = Math.max(1, configured.filter((n) => providerOfSlot(n) === p).length);
      const stop = stopOf(p, keys);
      const sum = mine.reduce(
        (a, n) => ({
          requests: a.requests + this.slotDay(n).requests,
          tokens: a.tokens + this.slotDay(n).tokens,
        }),
        { requests: 0, tokens: 0 },
      );
      providers[p] = { ...sum, ...this.opts.limits[p], requestStop: stop.r, tokenStop: stop.t };
      tokens += sum.tokens;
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
      slots,
    };
  }
}

function num(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}
