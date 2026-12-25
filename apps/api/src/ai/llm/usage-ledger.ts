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
 * Counters are kept per lane, one key slot with one model ("gemini#2|gemini-helium"). The gate
 * counts requests per lane against its daily limit (all of it on a free key, 80% on a billed one),
 * tokens only when a token limit is set (Google meters requests, not tokens per day), and, when
 * set, USD (PLAN D13: free models cost $0, so USD alone never trips). The rows also say which key
 * each model used last, so a restart carries on the turn order. If the ledger directory is not
 * writable (Cloud Run, or the API's read-only data mount) it keeps in-memory counters and writes
 * the same lines to stdout. A recording failure never breaks the call path. A lane's day is its
 * provider's: Gemini quotas reset at midnight Pacific, Groq's at midnight UTC. Calls and spend in
 * the snapshot are for the UTC day.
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
import { dayKey } from './days';
import {
  BUDGET_REASON,
  LlmUnavailableError,
  laneId,
  modelKey,
  providerOfSlot,
  type LaneLimit,
  type LlmKind,
  type ProviderId,
} from './types';

export interface LedgerOptions {
  /** Directory for llm_usage.jsonl; null = no files (stdout only). */
  dir: string | null;
  /** Limits of one key, per `provider:model`; a model not listed is not gated. */
  limits: Readonly<Record<string, LaneLimit>>;
  /** Configured key slots, so a snapshot lists lanes that have not been used yet. */
  slots?: readonly string[];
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

export interface LaneDay {
  requests: number;
  tokens: number;
}

export interface LaneStatus extends LaneDay {
  slot: string;
  model: string;
  requestStop: number | null;
  tokenStop: number | null;
}

export interface UsageSnapshot {
  /** The UTC day of `calls` and `spendUsd`. */
  day: string;
  calls: number;
  /** Tokens of every lane, each over its provider's day. */
  tokens: number;
  spendUsd: number;
  budgetUsd: number | null;
  persistence: 'file' | 'stdout';
  /** Per lane id, `<slot>|<model>`. */
  lanes: Record<string, LaneStatus>;
}

const FILE = 'llm_usage.jsonl';
const ROLLUP = 'llm_usage_daily.json';

export class UsageLedger {
  private day: string;
  /** `<day>|<lane id>` -> that lane's use on that day. */
  private perLane = new Map<string, LaneDay>();
  /** `provider:model` -> the slot of its latest row, of any day. */
  private lastSlots = new Map<string, string>();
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
    this.day = this.utcDay();
    this.mode = opts.dir ? 'file' : 'stdout';
    this.sync();
  }

  private utcDay(): string {
    return this.now().toISOString().slice(0, 10);
  }

  private rollDay(): void {
    const today = this.utcDay();
    if (today === this.day) return;
    this.day = today;
    this.calls = 0;
    this.spendUsd = 0;
  }

  private resetCounters(): void {
    this.perLane = new Map();
    this.lastSlots = new Map();
    this.calls = 0;
    this.spendUsd = 0;
  }

  /** A lane's use in its provider's current day. */
  private used(slot: string, model: string): LaneDay {
    const day = dayKey(providerOfSlot(slot), this.now());
    return this.perLane.get(`${day}|${laneId(slot, model)}`) ?? { requests: 0, tokens: 0 };
  }

  /** Folds one ledger row into the counters; a row of a past day or a corrupt one adds nothing. */
  private apply(row: Record<string, unknown>): void {
    const ts = row['ts'];
    const provider = row['provider'];
    if (typeof ts !== 'string' || (provider !== 'groq' && provider !== 'gemini')) return;
    const at = new Date(ts);
    if (Number.isNaN(at.getTime())) return;
    const slot = typeof row['slot'] === 'string' && row['slot'] !== '' ? row['slot'] : provider;
    const model = typeof row['model'] === 'string' ? row['model'] : '';
    this.lastSlots.set(modelKey({ provider, model }), slot);
    const day = dayKey(provider, at);
    if (day >= dayKey(provider, this.now())) {
      const key = `${day}|${laneId(slot, model)}`;
      const used = this.perLane.get(key) ?? { requests: 0, tokens: 0 };
      used.requests += 1;
      used.tokens += num(row['input_tokens']) + num(row['output_tokens']);
      this.perLane.set(key, used);
    }
    if (!ts.startsWith(this.day)) return;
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

  /** The slot that last answered with this model, for carrying the turn order over a restart. */
  lastSlot(provider: ProviderId, model: string): string | null {
    this.rollDay();
    this.sync();
    return this.lastSlots.get(modelKey({ provider, model })) ?? null;
  }

  /** The lane's requests and tokens so far today. */
  usedToday(slot: string, model: string): LaneDay {
    this.rollDay();
    this.sync();
    return { ...this.used(slot, model) };
  }

  /** Where the lane stops: null for a model with no limit listed. */
  private stopsOf(slot: string, model: string): { r: number; t: number | null } | null {
    const limit = this.opts.limits[modelKey({ provider: providerOfSlot(slot), model })];
    if (!limit) return null;
    return {
      r: Math.floor(limit.perDay * limit.stopFraction),
      t: limit.tokensPerDay === null ? null : Math.floor(limit.tokensPerDay * limit.stopFraction),
    };
  }

  /** Throws LlmUnavailableError('budget') when one more call would pass the stop line. */
  checkBudget(slot: string, model: string, estimatedTokens = 0): void {
    const used = this.usedToday(slot, model);
    const stop = this.stopsOf(slot, model);
    const lane = laneId(slot, model);
    if (stop && used.requests + 1 > stop.r) {
      throw new LlmUnavailableError(
        BUDGET_REASON,
        'budget',
        `Daily AI request budget reached for ${lane} (${used.requests}/${stop.r}).`,
      );
    }
    if (stop && stop.t !== null && used.tokens + estimatedTokens > stop.t) {
      throw new LlmUnavailableError(
        BUDGET_REASON,
        'budget',
        `Daily AI token budget reached for ${lane} (${used.tokens}/${stop.t}).`,
      );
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

  /** True when the lane has headroom (used by /ai/status; same rule as checkBudget). */
  hasBudget(slot: string, model: string): boolean {
    try {
      this.checkBudget(slot, model);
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
      const day = this.used(slot, input.model);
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
    const names = new Set<string>();
    for (const slot of this.opts.slots ?? []) {
      const prefix = `${providerOfSlot(slot)}:`;
      for (const key of Object.keys(this.opts.limits)) {
        if (key.startsWith(prefix)) names.add(laneId(slot, key.slice(prefix.length)));
      }
    }
    for (const key of this.perLane.keys()) {
      const [day, slot, model] = key.split('|') as [string, string, string];
      if (day === dayKey(providerOfSlot(slot), this.now())) names.add(laneId(slot, model));
    }
    const lanes: UsageSnapshot['lanes'] = {};
    let tokens = 0;
    for (const name of names) {
      const [slot, model] = name.split('|') as [string, string];
      const used = this.used(slot, model);
      const stop = this.stopsOf(slot, model);
      lanes[name] = {
        slot,
        model,
        ...used,
        requestStop: stop?.r ?? null,
        tokenStop: stop?.t ?? null,
      };
      tokens += used.tokens;
    }
    const usd = this.opts.dailyBudgetUsd ?? 0;
    return {
      day: this.day,
      calls: this.calls,
      tokens,
      spendUsd: this.spendUsd,
      budgetUsd: usd > 0 ? usd : null,
      persistence: this.mode,
      lanes,
    };
  }
}

function num(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}
