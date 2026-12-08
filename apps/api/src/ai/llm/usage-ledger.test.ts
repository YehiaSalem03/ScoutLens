import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LlmUnavailableError } from './types';
import { UsageLedger, type LedgerOptions, type RecordInput } from './usage-ledger';

const LIMITS = {
  groq: { requestsPerDay: 10, tokensPerDay: 1000 },
  gemini: { requestsPerDay: 5, tokensPerDay: 500 },
};

const sample = (over: Partial<RecordInput> = {}): RecordInput => ({
  kind: 'narration',
  provider: 'groq',
  model: 'openai/gpt-oss-20b',
  priced: true,
  freeTier: true,
  inputTokens: 100,
  outputTokens: 50,
  cachedInputTokens: 0,
  costInputUsd: 0,
  costOutputUsd: 0,
  costUsd: 0,
  rates: { input_per_1m: 0, output_per_1m: 0 },
  ...over,
});

let dir: string;
let clock: Date;
const opts = (over: Partial<LedgerOptions> = {}): LedgerOptions => ({
  dir,
  limits: LIMITS,
  stopFraction: 0.8,
  now: () => clock,
  stdout: () => {},
  ...over,
});

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'ledger-'));
  clock = new Date('2026-12-08T10:00:00Z');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('UsageLedger', () => {
  it('writes the skill-format JSONL line with day counters', () => {
    const l = new UsageLedger(opts());
    l.record(sample());
    l.record(sample({ kind: 'chat' }));
    const lines = readFileSync(join(dir, 'llm_usage.jsonl'), 'utf8')
      .trim()
      .split('\n')
      .map((x) => JSON.parse(x));
    expect(lines[1]).toMatchObject({
      ts: '2026-12-08T10:00:00.000Z',
      kind: 'chat',
      model: 'openai/gpt-oss-20b',
      priced: true,
      input_tokens: 100,
      output_tokens: 50,
      cached_input_tokens: 0,
      cost_usd: 0,
      day_spend_usd: 0,
      day_calls: 2,
      rates: { input_per_1m: 0, output_per_1m: 0 },
    });
  });

  it('seeds today counters from the file on restart (and ignores yesterday and torn lines)', () => {
    const a = new UsageLedger(opts());
    a.record(sample());
    a.record(sample({ costUsd: 0.5 }));
    writeFileSync(
      join(dir, 'llm_usage.jsonl'),
      readFileSync(join(dir, 'llm_usage.jsonl'), 'utf8') +
        JSON.stringify({
          ts: '2026-12-07T23:59:00Z',
          provider: 'groq',
          input_tokens: 999,
          output_tokens: 1,
          cost_usd: 9,
        }) +
        '\n{"ts":"2026-12-08T11',
    );
    const b = new UsageLedger(opts());
    const s = b.snapshot();
    expect(s.calls).toBe(2);
    expect(s.providers.groq).toMatchObject({ requests: 2, tokens: 300 });
    expect(s.spendUsd).toBe(0.5);
  });

  it('stops at 80% of the request limit', () => {
    const l = new UsageLedger(opts());
    for (let i = 0; i < 8; i++) l.record(sample({ inputTokens: 1, outputTokens: 0 }));
    expect(() => l.checkBudget('groq')).toThrow(LlmUnavailableError);
    expect(() => l.checkBudget('gemini')).not.toThrow();
  });

  it('stops when the estimated tokens would pass 80% of the token limit', () => {
    const l = new UsageLedger(opts());
    l.record(sample({ inputTokens: 500, outputTokens: 100 }));
    expect(() => l.checkBudget('groq', 200)).not.toThrow(); // 800 = the stop line itself
    expect(() => l.checkBudget('groq', 201)).toThrow(/token budget/);
  });

  it('enforces the USD ceiling when set', () => {
    const l = new UsageLedger(opts({ dailyBudgetUsd: 1 }));
    l.record(sample({ costUsd: 1 }));
    expect(() => l.checkBudget('groq')).toThrow(/spend ceiling/);
  });

  it('resets counters when the UTC day rolls over', () => {
    const l = new UsageLedger(opts());
    for (let i = 0; i < 8; i++) l.record(sample({ inputTokens: 1, outputTokens: 0 }));
    clock = new Date('2026-12-09T00:00:01Z');
    expect(() => l.checkBudget('groq')).not.toThrow();
    expect(l.snapshot().calls).toBe(0);
  });

  it('falls back to stdout when the directory is not writable, keeping memory counters', () => {
    const blocker = join(dir, 'file-not-dir');
    writeFileSync(blocker, 'x');
    const out: string[] = [];
    const warnings: string[] = [];
    const l = new UsageLedger(
      opts({
        dir: join(blocker, 'logs'),
        stdout: (x) => out.push(x),
        warn: (m) => warnings.push(m),
      }),
    );
    l.record(sample());
    expect(out).toHaveLength(1);
    expect(JSON.parse(out[0] as string).day_calls).toBe(1);
    expect(l.snapshot()).toMatchObject({ persistence: 'stdout', calls: 1 });
    expect(warnings[0]).toMatch(/not writable/);
  });

  it('with no directory it logs every line to stdout', () => {
    const out: string[] = [];
    const l = new UsageLedger(opts({ dir: null, stdout: (x) => out.push(x) }));
    l.record(sample());
    expect(out).toHaveLength(1);
  });

  it('a ledger failure never throws out of record()', () => {
    mkdirSync(join(dir, 'llm_usage.jsonl')); // a directory where the file should be
    const l = new UsageLedger(opts());
    expect(() => l.record(sample())).not.toThrow();
  });
});
