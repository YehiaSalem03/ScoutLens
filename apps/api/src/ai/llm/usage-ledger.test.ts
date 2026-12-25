import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LlmUnavailableError, type LaneLimit } from './types';
import { UsageLedger, type LedgerOptions, type RecordInput } from './usage-ledger';

const GPT = 'openai/gpt-oss-20b';
const LITE = 'gemini-3.5-flash-lite';
const HELIUM = 'gemini-helium';

const lane = (perDay: number, tokensPerDay: number | null): LaneLimit => ({
  perMinute: null,
  perDay,
  tokensPerDay,
  stopFraction: 0.8,
});
const LIMITS = {
  [`groq:${GPT}`]: lane(10, 1000),
  [`gemini:${LITE}`]: lane(5, 500),
  [`gemini:${HELIUM}`]: lane(5, 500),
};

const onGemini = (slot: string, over: Partial<RecordInput> = {}): RecordInput =>
  sample({ provider: 'gemini', slot, model: LITE, ...over });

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
          model: 'openai/gpt-oss-20b',
          input_tokens: 999,
          output_tokens: 1,
          cost_usd: 9,
        }) +
        '\n{"ts":"2026-12-08T11',
    );
    const b = new UsageLedger(opts());
    const s = b.snapshot();
    expect(s.calls).toBe(2);
    expect(s.lanes[`groq|${GPT}`]).toMatchObject({ requests: 2, tokens: 300 });
    expect(s.spendUsd).toBe(0.5);
  });

  it('stops at 80% of the request limit', () => {
    const l = new UsageLedger(opts());
    for (let i = 0; i < 8; i++) l.record(sample({ inputTokens: 1, outputTokens: 0 }));
    expect(() => l.checkBudget('groq', GPT)).toThrow(LlmUnavailableError);
    expect(() => l.checkBudget('gemini#1', LITE)).not.toThrow();
  });

  it('stops when the estimated tokens would pass 80% of the token limit', () => {
    const l = new UsageLedger(opts());
    l.record(sample({ inputTokens: 500, outputTokens: 100 }));
    expect(() => l.checkBudget('groq', GPT, 200)).not.toThrow(); // 800 = the stop line itself
    expect(() => l.checkBudget('groq', GPT, 201)).toThrow(/token budget/);
  });

  it('enforces the USD ceiling when set', () => {
    const l = new UsageLedger(opts({ dailyBudgetUsd: 1 }));
    l.record(sample({ costUsd: 1 }));
    expect(() => l.checkBudget('groq', GPT)).toThrow(/spend ceiling/);
  });

  it('resets counters when the UTC day rolls over', () => {
    const l = new UsageLedger(opts());
    for (let i = 0; i < 8; i++) l.record(sample({ inputTokens: 1, outputTokens: 0 }));
    clock = new Date('2026-12-09T00:00:01Z');
    expect(() => l.checkBudget('groq', GPT)).not.toThrow();
    expect(l.snapshot().calls).toBe(0);
  });

  it("starts a Gemini lane's day at midnight Pacific", () => {
    const l = new UsageLedger(opts());
    for (let i = 0; i < 4; i++) l.record(onGemini('gemini#1'));
    clock = new Date('2026-12-09T07:59:59Z'); // still 8 December there
    expect(() => l.checkBudget('gemini#1', LITE)).toThrow(/request budget/);
    expect(new UsageLedger(opts()).usedToday('gemini#1', LITE).requests).toBe(4);
    clock = new Date('2026-12-09T08:00:00Z');
    expect(() => l.checkBudget('gemini#1', LITE)).not.toThrow();
    expect(new UsageLedger(opts()).usedToday('gemini#1', LITE).requests).toBe(0);
  });

  it('uses the whole limit of a free lane', () => {
    const l = new UsageLedger(
      opts({ limits: { [`groq:${GPT}`]: { ...lane(10, null), stopFraction: 1 } } }),
    );
    for (let i = 0; i < 9; i++) l.record(sample());
    expect(() => l.checkBudget('groq', GPT)).not.toThrow();
    l.record(sample());
    expect(() => l.checkBudget('groq', GPT)).toThrow(/request budget/);
  });

  it('remembers which slot last answered each model, of any day', () => {
    const a = new UsageLedger(opts());
    a.record(onGemini('gemini#2'));
    a.record(onGemini('gemini#3', { model: HELIUM }));
    clock = new Date('2026-12-20T10:00:00Z');
    const b = new UsageLedger(opts());
    expect(b.lastSlot('gemini', LITE)).toBe('gemini#2');
    expect(b.lastSlot('gemini', HELIUM)).toBe('gemini#3');
    expect(b.lastSlot('groq', GPT)).toBeNull();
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

describe('UsageLedger across processes and lanes', () => {
  it('keeps counters per key slot and model', () => {
    const l = new UsageLedger(opts({ slots: ['gemini#1', 'gemini#2'] }));
    l.record(onGemini('gemini#1'));
    l.record(onGemini('gemini#1'));
    l.record(onGemini('gemini#1', { model: HELIUM }));
    l.record(onGemini('gemini#2'));
    const { lanes } = l.snapshot();
    expect(lanes[`gemini#1|${LITE}`]).toMatchObject({ requests: 2, requestStop: 4 });
    expect(lanes[`gemini#1|${HELIUM}`]).toMatchObject({ requests: 1 });
    expect(lanes[`gemini#2|${LITE}`]).toMatchObject({ requests: 1 });
    expect(lanes[`gemini#2|${HELIUM}`]).toMatchObject({ requests: 0, requestStop: 4 });
  });

  it('gates one lane without touching its sibling key or model', () => {
    const l = new UsageLedger(opts());
    for (let i = 0; i < 4; i++) l.record(onGemini('gemini#1'));
    expect(() => l.checkBudget('gemini#1', LITE)).toThrow(/request budget reached for gemini#1/);
    expect(() => l.checkBudget('gemini#2', LITE)).not.toThrow();
    expect(() => l.checkBudget('gemini#1', HELIUM)).not.toThrow();
  });

  it('does not gate on tokens when the lane has no token limit', () => {
    const l = new UsageLedger(opts({ limits: { [`gemini:${LITE}`]: lane(5, null) } }));
    l.record(onGemini('gemini#1', { inputTokens: 5_000_000 }));
    expect(() => l.checkBudget('gemini#1', LITE, 5_000_000)).not.toThrow();
    expect(l.snapshot().lanes[`gemini#1|${LITE}`]).toMatchObject({
      tokens: 5_000_050,
      tokenStop: null,
    });
  });

  it('two ledgers writing to one directory both see every call and lose none', () => {
    const a = new UsageLedger(opts());
    const b = new UsageLedger(opts()); // a second process: the API and an eval run
    a.record(onGemini('gemini#1'));
    b.record(onGemini('gemini#1'));
    a.record(onGemini('gemini#2'));
    b.record(onGemini('gemini#1'));
    a.record(onGemini('gemini#1'));
    // 4 on #1 is the stop line (5 * 0.8): both writers must now refuse it.
    expect(() => a.checkBudget('gemini#1', LITE)).toThrow(/request budget/);
    expect(() => b.checkBudget('gemini#1', LITE)).toThrow(/request budget/);
    for (const l of [a, b]) {
      const s = l.snapshot();
      expect(s.calls).toBe(5);
      expect(s.lanes[`gemini#1|${LITE}`]?.requests).toBe(4);
      expect(s.lanes[`gemini#2|${LITE}`]?.requests).toBe(1);
    }
    const lines = readFileSync(join(dir, 'llm_usage.jsonl'), 'utf8').trim().split('\n');
    expect(lines).toHaveLength(5);
    const rollup = JSON.parse(readFileSync(join(dir, 'llm_usage_daily.json'), 'utf8'));
    expect(rollup.calls).toBe(5);
    expect(rollup.lanes[`gemini#1|${LITE}`].requests).toBe(4);
    expect(readdirSync(dir).filter((f) => f.endsWith('.tmp'))).toEqual([]);
  });

  it('a third process starting later seeds the same counters from the file', () => {
    const a = new UsageLedger(opts());
    const b = new UsageLedger(opts());
    a.record(onGemini('gemini#1'));
    b.record(sample({ provider: 'groq' }));
    const c = new UsageLedger(opts());
    expect(c.snapshot()).toMatchObject({ calls: 2 });
    expect(c.snapshot().lanes[`gemini#1|${LITE}`]?.requests).toBe(1);
  });

  it('ignores a half-written line until the writer finishes it', () => {
    const a = new UsageLedger(opts());
    a.record(sample());
    const path = join(dir, 'llm_usage.jsonl');
    const full = JSON.stringify({
      ts: clock.toISOString(),
      provider: 'groq',
      input_tokens: 1,
      output_tokens: 1,
      cost_usd: 0,
    });
    writeFileSync(path, readFileSync(path, 'utf8') + full.slice(0, 20));
    expect(a.snapshot().calls).toBe(1);
    writeFileSync(path, readFileSync(path, 'utf8') + full.slice(20) + '\n');
    expect(a.snapshot().calls).toBe(2);
  });
});
