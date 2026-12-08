/**
 * The eval runner (PLAN section 10). Run as a Vitest file because the API is Nest: it needs the
 * SWC decorator transform that plain Node cannot do. `scripts/run.mjs` picks the mode:
 *
 *   --fixtures  replay cassettes against the synthetic fixture DB (CI; no key, no network)
 *   --record    author cassettes with the offline policy (questions.yaml `script`)
 *   --live      use the configured provider (GROQ_API_KEY); with EVAL_RECORD=1 also refresh cassettes
 *
 * The real loop, tools, validator and renderer run in every mode; only the model is swapped.
 */
import 'reflect-metadata';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { parse } from 'yaml';
import { AppModule } from '../../apps/api/src/app.module';
import { loadEnv } from '../../apps/api/src/config/env';
import { configureApp } from '../../apps/api/src/configure-app';
import { runChat, type ChatLlm } from '../../apps/api/src/ai/agent/chat-loop';
import type { AgentDeps } from '../../apps/api/src/ai/agent/tools';
import { LlmClient } from '../../apps/api/src/ai/llm/llm-client';
import { KnownNamesService } from '../../apps/api/src/ai/narration/known-names.service';
import { CompareService } from '../../apps/api/src/compare/compare.service';
import { PlayersService } from '../../apps/api/src/players/players.service';
import { SearchService } from '../../apps/api/src/search/search.service';
import { SimilarityService } from '../../apps/api/src/similarity/similarity.service';
import { SquadLabService } from '../../apps/api/src/squad-lab/squad-lab.service';
import { TeamsService } from '../../apps/api/src/teams/teams.service';
import { loadCassette, recordingLlm, replayLlm, saveCassette, type EvalLlm, type ModelRequest } from './cassette';
import { policyLlm } from './policy';
import { byCategory, markdown, type EvalReport } from './report';
import { gate, scoreQuestion, summarise, type RunRecord } from './score';
import { questionSchema, type Cassette, type Question } from './types';

const HERE = dirname(fileURLToPath(import.meta.url));
const EVALS_DIR = resolve(HERE, '..');
const REPO_ROOT = resolve(EVALS_DIR, '..');
const CASSETTES = join(EVALS_DIR, 'cassettes');
const RESULTS = join(EVALS_DIR, 'results');
const MODE = (process.env['EVAL_MODE'] ?? 'fixtures') as EvalReport['mode'];
const REPAIR_MARK = 'Your answer broke these rules';

function questions(): Question[] {
  const raw = parse(readFileSync(join(EVALS_DIR, 'questions.yaml'), 'utf8')) as unknown[];
  const parsed = raw.map((q) => questionSchema.parse(q));
  const ids = new Set(parsed.map((q) => q.id));
  if (ids.size !== parsed.length) throw new Error('questions.yaml has a duplicate id');
  return parsed;
}

let app: Awaited<ReturnType<typeof boot>>;
async function boot() {
  const env = loadEnv({
    NODE_ENV: 'test',
    DATA_DIR: join(REPO_ROOT, 'data'),
    DATA_SCOPE: 'fixture',
    LOG_LEVEL: 'silent',
    // Live mode reads the provider key and AI switches from the real environment.
    AI_ENABLED: '1',
    ...(MODE === 'live' ? (process.env as Record<string, string>) : {}),
  });
  const moduleRef = await Test.createTestingModule({ imports: [AppModule.forRoot(env)] }).compile();
  const nest = moduleRef.createNestApplication({ bufferLogs: true });
  configureApp(nest, env);
  await nest.init();
  return nest;
}

beforeAll(async () => {
  app = await boot();
}, 60_000);
afterAll(async () => {
  await app?.close();
});

it(
  `eval suite (${MODE})`,
  async () => {
    const get = <T>(t: new (...a: never[]) => T): T => app.get(t, { strict: false });
    const deps = {
      search: get(SearchService),
      players: get(PlayersService),
      compare: get(CompareService),
      similarity: get(SimilarityService),
      teams: get(TeamsService),
      squadLab: get(SquadLabService),
    } as unknown as AgentDeps;
    const names = await get(KnownNamesService).get();
    const live = get(LlmClient) as unknown as EvalLlm;

    const records: RunRecord[] = [];
    const sources = new Set<string>();
    for (const q of questions()) {
      let repaired = false;
      let modelCalls = 0;
      let cassette: Cassette | null = loadCassette(CASSETTES, q.id);
      if (cassette) sources.add(cassette.source);
      let inner: EvalLlm;
      if (MODE === 'record') {
        cassette = { id: q.id, source: 'scripted', entries: {} };
        inner = recordingLlm(policyLlm(q), cassette);
      } else if (MODE === 'live') {
        if (process.env['EVAL_RECORD'] === '1') cassette = { id: q.id, source: 'live', entries: {} };
        inner = cassette && process.env['EVAL_RECORD'] === '1' ? recordingLlm(live, cassette) : live;
      } else {
        inner = replayLlm(cassette, q.id);
      }
      const llm: ChatLlm = {
        availability: () => inner.availability(),
        complete: async (req: ModelRequest) => {
          modelCalls += 1;
          if (req.messages.some((m) => typeof m.content === 'string' && m.content.startsWith(REPAIR_MARK))) repaired = true;
          return inner.complete(req);
        },
      } as unknown as ChatLlm;

      try {
        const r = await runChat({
          llm,
          deps,
          names,
          messages: [{ role: 'user', content: q.question }],
          ...(q.context ? { context: q.context as never } : {}),
        });
        records.push({
          question: q,
          repaired,
          modelCalls,
          result: {
            source: r.source,
            text: r.text,
            template: r.template,
            facts: r.facts.map((f) => ({ id: f.id, kind: f.kind, display: f.display })),
            toolsUsed: r.toolsUsed.map((t) => ({ tool: t.tool, ok: t.ok })),
            fallbackCause: r.fallbackCause,
          },
        });
        if ((MODE === 'record' || process.env['EVAL_RECORD'] === '1') && cassette) saveCassette(CASSETTES, cassette);
      } catch (e) {
        records.push({ question: q, repaired, modelCalls, result: null, error: e instanceof Error ? e.message : String(e) });
      }
    }

    const scores = records.map((r) => scoreQuestion(r, names.map((n) => n.name)));
    const summary = summarise(scores);
    const failures = gate(summary);
    const report: EvalReport = {
      mode: MODE,
      generated_at: new Date().toISOString(),
      cassette_source: MODE === 'live' ? 'none' : sources.size === 0 ? (MODE === 'record' ? 'scripted' : 'none') : sources.size > 1 ? 'mixed' : (sources.values().next().value as 'scripted' | 'live'),
      summary,
      by_category: byCategory(scores),
      failures,
      questions: scores,
    };
    mkdirSync(RESULTS, { recursive: true });
    writeFileSync(join(RESULTS, MODE === 'live' ? 'latest.json' : 'fixtures.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    writeFileSync(join(RESULTS, MODE === 'live' ? 'latest.md' : 'fixtures.md'), markdown(report), 'utf8');
    console.log(markdown(report));
    expect(failures).toEqual([]);
  },
  600_000,
);
