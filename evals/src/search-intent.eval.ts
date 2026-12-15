/**
 * The description-search evals (PLAN round 5, step 3.4): about a dozen cases run against the real
 * service, grounding and rules, with only the model scripted.
 *
 * Offline in every mode. `--fixtures` replays; `--record` also rewrites `cassettes/search-intent.json`,
 * the hash of what the model is shown per case, so a change to the prompt or the catalog fails loudly
 * (re-record) instead of replaying an answer to a different request. A live run skips these: the
 * suite is about the grounding gate, and a live model would only spend free-tier calls on it.
 * The gate fails on any kept number that is not in the text (see search-intent-gate.ts).
 */
import 'reflect-metadata';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { z } from 'zod';
import { LlmOutputError } from '../../apps/api/src/ai/llm/types';
import {
  modelIntentSchema,
  searchIntentFiltersSchema,
} from '../../apps/api/src/ai/search-intent/search-intent.schemas';
import {
  SearchIntentService,
  type IntentLlm,
} from '../../apps/api/src/ai/search-intent/search-intent.service';
import { requestHash } from './cassette';
import { ungroundedNumbers } from './search-intent-gate';

const HERE = dirname(fileURLToPath(import.meta.url));
const EVALS_DIR = resolve(HERE, '..');
const CASES = join(EVALS_DIR, 'search-intent.yaml');
const CASSETTE = join(EVALS_DIR, 'cassettes', 'search-intent.json');
const MODE = process.env['EVAL_MODE'] ?? 'fixtures';

const caseSchema = z.object({
  id: z.string(),
  kind: z.enum(['mapping', 'refusal', 'unsupported']),
  text: z.string().min(1).max(200),
  reply: modelIntentSchema.nullable(),
  expect: searchIntentFiltersSchema
    .partial()
    .extend({ refusal: z.boolean().optional(), unsupported: z.array(z.string()).optional() }),
});
type Case = z.infer<typeof caseSchema>;

const cassetteFile = z.object({
  source: z.literal('scripted'),
  entries: z.record(z.string(), z.string()),
});

function cases(): Case[] {
  const raw = parse(readFileSync(CASES, 'utf8')) as unknown[];
  const parsed = raw.map((c) => caseSchema.parse(c));
  if (new Set(parsed.map((c) => c.id)).size !== parsed.length)
    throw new Error('search-intent.yaml has a duplicate id');
  return parsed;
}

describe.skipIf(MODE === 'live')(`search-intent evals (${MODE})`, () => {
  const all = cases();
  const hashes: Record<string, string> = {};
  const recorded = existsSync(CASSETTE)
    ? cassetteFile.parse(JSON.parse(readFileSync(CASSETTE, 'utf8'))).entries
    : {};

  it('has the planned mix of cases', () => {
    const count = (k: Case['kind']) => all.filter((c) => c.kind === k).length;
    expect(count('mapping')).toBeGreaterThanOrEqual(8);
    expect(count('refusal')).toBeGreaterThanOrEqual(2);
    expect(count('unsupported')).toBeGreaterThanOrEqual(2);
  });

  for (const c of all) {
    it(`${c.id}: ${c.kind} "${c.text}"`, async () => {
      let called = 0;
      const llm = {
        availability: () => ({ available: true, reason: null, code: 'ok' as const }),
        completeJson: async (req: Parameters<IntentLlm['completeJson']>[0]) => {
          called += 1;
          if (c.reply === null) throw new Error('A refusal must not reach the model.');
          hashes[c.id] = requestHash({ kind: req.kind, role: req.role, messages: req.messages });
          const parsed = modelIntentSchema.safeParse(c.reply);
          if (!parsed.success) throw new LlmOutputError('scripted reply is invalid', '{}');
          return { data: parsed.data, result: {} };
        },
      } as unknown as IntentLlm;

      const r = await new SearchIntentService(llm).resolve({ text: c.text });

      // The gate: every kept number is in the text, a preset, or the documented default.
      expect(ungroundedNumbers(r.filters, c.text)).toEqual([]);
      if (c.expect.refusal) {
        expect(r.refusal).not.toBeNull();
        expect(called).toBe(0);
        return;
      }
      expect(r.refusal).toBeNull();
      expect(r.source).toBe('model');
      const { unsupported, ...golden } = c.expect;
      delete golden.refusal;
      expect(r.filters).toMatchObject(golden);
      if (unsupported) expect(r.unsupported).toEqual(unsupported);

      if (MODE !== 'record' && c.reply !== null) {
        const want = recorded[c.id];
        expect(
          want,
          `No recorded request for ${c.id}: run \`pnpm --filter evals run --record\`.`,
        ).toBeDefined();
        expect(
          hashes[c.id],
          `The prompt or catalog changed for ${c.id}: re-record the search-intent cassette.`,
        ).toBe(want);
      }
    });
  }

  it.runIf(MODE === 'record')('writes the cassette', () => {
    mkdirSync(dirname(CASSETTE), { recursive: true });
    writeFileSync(
      CASSETTE,
      `${JSON.stringify({ source: 'scripted', entries: hashes }, null, 2)}\n`,
      'utf8',
    );
  });
});
