/**
 * The eval runner (PLAN section 10). Run as a Vitest file because the API is Nest: it needs the
 * SWC decorator transform that plain Node cannot do. `scripts/run.mjs` picks the mode:
 *
 *   --fixtures  replay cassettes against the synthetic fixture DB (CI; no key, no network)
 *   --record    author cassettes with the offline policy (questions.yaml `script`)
 *   --live      use the configured provider (GROQ_API_KEY); with EVAL_RECORD=1 also refresh cassettes
 *
 * Flags: `--k N` runs each question N times and reports pass^k (live and record only; a replay is
 * deterministic). `--judge` (live only) has `EVAL_JUDGE_MODEL` (default: the narrate model) count
 * claims the tool results do not support.
 *
 * Live-only flags: `--rpm N` and `--tpm N` pace model calls under a free-tier limit; `--only a,b`
 * runs the named question ids, categories or tags (`h2h` is the fixed 20-question head-to-head
 * set); `--label x` writes `results/latest-x.{json,md}` instead of `latest.*`; `--providers a,b`
 * sets the provider order for both roles. `scripts/run.mjs` passes them as EVAL_* env vars.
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
import { ScoutDataService } from '../../apps/api/src/ai/agent/data/scout-data.service';
import type { AgentDeps } from '../../apps/api/src/ai/agent/tools';
import { LlmClient } from '../../apps/api/src/ai/llm/llm-client';
import { KnownNamesService } from '../../apps/api/src/ai/narration/known-names.service';
import { CompareService } from '../../apps/api/src/compare/compare.service';
import { PlayersService } from '../../apps/api/src/players/players.service';
import { SearchService } from '../../apps/api/src/search/search.service';
import { SimilarityService } from '../../apps/api/src/similarity/similarity.service';
import { SquadLabService } from '../../apps/api/src/squad-lab/squad-lab.service';
import { MatchesService } from '../../apps/api/src/matches/matches.service';
import { TeamsService } from '../../apps/api/src/teams/teams.service';
import {
  loadCassette,
  recordingLlm,
  replayLlm,
  saveCassette,
  type EvalLlm,
  type ModelRequest,
} from './cassette';
import { judgeAnswer } from './judge';
import { Pacer, selectQuestions } from './pacing';
import { policyLlm } from './policy';
import { byCategory, markdown, type EvalReport } from './report';
import {
  gate,
  passPowerK,
  scoreQuestion,
  summarise,
  type RunRecord,
  type RunToolCall,
} from './score';
import { questionSchema, type Cassette, type Question } from './types';

const HERE = dirname(fileURLToPath(import.meta.url));
const EVALS_DIR = resolve(HERE, '..');
const REPO_ROOT = resolve(EVALS_DIR, '..');
const CASSETTES = join(EVALS_DIR, 'cassettes');
const RESULTS = join(EVALS_DIR, 'results');
const MODE = (process.env['EVAL_MODE'] ?? 'fixtures') as EvalReport['mode'];
const REPAIR_MARK = 'Your answer broke these rules';
/** Runs per question: a replay is deterministic, so only live and record runs repeat. */
const K =
  MODE === 'fixtures'
    ? 1
    : Math.max(1, Math.min(10, Number.parseInt(process.env['EVAL_K'] ?? '1', 10) || 1));
const JUDGE = process.env['EVAL_JUDGE'] === '1' && MODE === 'live';
/** Pacing, label and subset apply to live runs only; a replay or a scripted record is offline. */
const posInt = (v: string | undefined): number | undefined => {
  const n = Number.parseInt(v ?? '', 10);
  return n > 0 ? n : undefined;
};
const PACER = new Pacer(
  MODE === 'live'
    ? { rpm: posInt(process.env['EVAL_RPM']), tpm: posInt(process.env['EVAL_TPM']) }
    : {},
);
const LABEL = MODE === 'live' ? (process.env['EVAL_LABEL'] ?? '').trim() : '';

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
    // The judge is the only caller of the narrate role in an eval, so its model is set there.
    ...(JUDGE && process.env['EVAL_JUDGE_MODEL']
      ? // A bare model name is taken to be a Groq one.
        {
          LLM_NARRATE_MODELS: process.env['EVAL_JUDGE_MODEL'].replace(
            /^(?!(groq|gemini):)/,
            'groq:',
          ),
        }
      : {}),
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
      data: get(ScoutDataService),
      search: get(SearchService),
      players: get(PlayersService),
      compare: get(CompareService),
      similarity: get(SimilarityService),
      teams: get(TeamsService),
      squadLab: get(SquadLabService),
      matches: get(MatchesService),
    } as unknown as AgentDeps;
    const live = get(LlmClient) as unknown as EvalLlm;

    const sources = new Set<string>();
    const names = await get(KnownNamesService).get();
    const known = names.map((n) => n.name);

    async function runQuestion(q: Question): Promise<RunRecord> {
      let repaired = false;
      let modelCalls = 0;
      const toolCalls: RunToolCall[] = [];
      let lastRequest: ModelRequest | null = null;
      let cassette: Cassette | null = loadCassette(CASSETTES, q.id);
      if (cassette) sources.add(cassette.source);
      let inner: EvalLlm;
      if (MODE === 'record') {
        cassette = { id: q.id, source: 'scripted', entries: {} };
        inner = recordingLlm(policyLlm(q), cassette);
      } else if (MODE === 'live') {
        if (process.env['EVAL_RECORD'] === '1')
          cassette = { id: q.id, source: 'live', entries: {} };
        inner =
          cassette && process.env['EVAL_RECORD'] === '1' ? recordingLlm(live, cassette) : live;
      } else {
        inner = replayLlm(cassette, q.id);
      }
      const llm: ChatLlm = {
        availability: () => inner.availability(),
        complete: async (req: ModelRequest) => {
          modelCalls += 1;
          lastRequest = req;
          if (
            req.messages.some(
              (m) => typeof m.content === 'string' && m.content.startsWith(REPAIR_MARK),
            )
          )
            repaired = true;
          if (PACER.active) await PACER.beforeCall();
          const reply = await inner.complete(req);
          if (PACER.active && reply.usage) PACER.afterCall(reply.usage);
          for (const c of reply.toolCalls)
            toolCalls.push({ tool: c.name, args: parseArgs(c.arguments) });
          return reply;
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
        if ((MODE === 'record' || process.env['EVAL_RECORD'] === '1') && cassette)
          saveCassette(CASSETTES, cassette);
        const evidence = ((lastRequest as ModelRequest | null)?.messages ?? []).flatMap((m) =>
          m.content?.includes('<data>') ? [m.content] : [],
        );
        return {
          question: q,
          repaired,
          modelCalls,
          ...(JUDGE && r.source === 'ai'
            ? { judge: await judgeAnswer(live, q.question, r.text, evidence) }
            : {}),
          result: {
            source: r.source,
            text: r.text,
            template: r.template,
            facts: r.facts.map((f) => ({ id: f.id, kind: f.kind, display: f.display })),
            toolsUsed: r.toolsUsed.map((t) => ({ tool: t.tool, ok: t.ok })),
            toolCalls,
            fallbackCause: r.fallbackCause,
          },
        };
      } catch (e) {
        return {
          question: q,
          repaired,
          modelCalls,
          result: null,
          error: e instanceof Error ? e.message : String(e),
        };
      }
    }

    const all = selectQuestions(questions(), process.env['EVAL_ONLY']);
    const runs: Array<ReturnType<typeof scoreQuestion>[]> = [];
    for (let run = 0; run < K; run += 1) {
      const recs: RunRecord[] = [];
      for (const q of all) recs.push(await runQuestion(q));
      runs.push(recs.map((r) => scoreQuestion(r, known)));
    }

    const scores = runs[0] ?? [];
    const summary = { ...summarise(scores), pass_k: MODE === 'fixtures' ? null : passPowerK(runs) };
    // The gate holds on every run, not only the first: one invented figure in any of k runs fails it.
    const failures = [...new Set(runs.flatMap((r) => gate(summarise(r))))];
    const report: EvalReport = {
      mode: MODE,
      generated_at: new Date().toISOString(),
      cassette_source:
        MODE === 'live'
          ? 'none'
          : sources.size === 0
            ? MODE === 'record'
              ? 'scripted'
              : 'none'
            : sources.size > 1
              ? 'mixed'
              : (sources.values().next().value as 'scripted' | 'live'),
      summary,
      by_category: byCategory(scores),
      failures,
      questions: scores,
    };
    mkdirSync(RESULTS, { recursive: true });
    writeFileSync(
      join(RESULTS, MODE === 'live' ? `${resultName()}.json` : 'fixtures.json'),
      `${JSON.stringify(report, null, 2)}\n`,
      'utf8',
    );
    writeFileSync(
      join(RESULTS, MODE === 'live' ? `${resultName()}.md` : 'fixtures.md'),
      markdown(report),
      'utf8',
    );
    console.log(markdown(report));
    expect(failures).toEqual([]);
  },
  // Paced live runs space calls to stay under free-tier limits, so they take far longer than replay.
  (MODE === 'live' ? 4 * 3_600_000 : 600_000) * K,
);

function resultName(): string {
  return LABEL ? `latest-${LABEL}` : 'latest';
}

function parseArgs(raw: string): unknown {
  try {
    return raw.trim() === '' ? {} : JSON.parse(raw);
  } catch {
    return null;
  }
}
