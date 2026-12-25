/**
 * `eval:real`: the real-data questions through the app's own chat engine, on the local database
 * and the configured keys (apps/api/.env). Saved answers are neither used nor written.
 *
 * `--dry-run` swaps in the synthetic database and a model that answers without a key, to check the
 * harness and every query before any allowance is spent.
 */
import 'reflect-metadata';
import { AsyncLocalStorage } from 'node:async_hooks';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Test } from '@nestjs/testing';
import { expect, it } from 'vitest';
import { AgentService } from '../../apps/api/src/ai/agent/agent.service';
import { runChat } from '../../apps/api/src/ai/agent/chat-loop';
import type { ChatRequestDto } from '../../apps/api/src/ai/agent/chat.schemas';
import { CHAT_LIMITS, STRONG_MODELS } from '../../apps/api/src/ai/limits';
import type { LlmConfig } from '../../apps/api/src/ai/llm/config';
import { LlmClient } from '../../apps/api/src/ai/llm/llm-client';
import { LLM_CONFIG } from '../../apps/api/src/ai/llm/llm.module';
import { UsageLedger } from '../../apps/api/src/ai/llm/usage-ledger';
import { Limiter } from '../../apps/api/src/ai/narration/limiter';
import { AppModule } from '../../apps/api/src/app.module';
import { loadEnv } from '../../apps/api/src/config/env';
import { DuckDbService } from '../../apps/api/src/data/duckdb.service';
import { strongLeft } from '../../apps/api/src/scripts/ai-answers';
import { CHECKS, type Check } from './checks';
import { latest, runQuestions, turnKey, type Question } from './runner';
import { score, summarise, type Answer, type Rows } from './score';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '..', '..');
const API = join(REPO_ROOT, 'apps', 'api');
const DRY = process.env['EVAL_REAL_DRY'] === '1';
const OUT = join(HERE, '..', 'results', DRY ? 'real-dry' : 'real');
const RESULTS = join(OUT, 'results.jsonl');

function environment(): Record<string, string> {
  if (DRY) {
    return {
      NODE_ENV: 'test',
      DATA_DIR: join(REPO_ROOT, 'data'),
      DATA_SCOPE: 'fixture',
      GEMINI_API_KEY_1: 'dry-run',
      LLM_LEDGER_DIR: join(OUT, 'ledger'),
      LLM_MODEL_LIMITS: [...STRONG_MODELS.value, 'gemini-3.5-flash-lite']
        .map((m) => `${m}=1000/1000`)
        .join(','),
      // `EVAL_REAL_LOG=warn` shows why a model was passed over.
      LOG_LEVEL: process.env['EVAL_REAL_LOG'] ?? 'silent',
    };
  }
  const file = join(API, '.env');
  if (existsSync(file)) process.loadEnvFile(file);
  const env: Record<string, string> = {
    ...(process.env as Record<string, string>),
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
  };
  // The file's paths are relative to apps/api, where the app runs.
  env['DATA_DIR'] = resolve(API, env['DATA_DIR'] || '../../data');
  for (const name of ['DUCKDB_PATH', 'LLM_LEDGER_DIR'])
    if (env[name]) env[name] = resolve(API, env[name] as string);
  return env;
}

const readAnswers = (): Answer[] =>
  existsSync(RESULTS)
    ? readFileSync(RESULTS, 'utf8')
        .split('\n')
        .flatMap((line) => {
          try {
            return [JSON.parse(line) as Answer];
          } catch {
            return [];
          }
        })
    : [];

const queriesOf = (check: Check): string[] =>
  [check.names?.sql, check.direction?.sql, check.weakness].filter((s) => s !== undefined);

it('answers the real-data questions', async () => {
  if (DRY) rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  const env = loadEnv(environment());
  const builder = Test.createTestingModule({ imports: [AppModule.forRoot(env)] });
  if (DRY) {
    builder.overrideProvider(LlmClient).useFactory({
      factory: (config: LlmConfig, ledger: UsageLedger) =>
        new LlmClient({
          config,
          ledger,
          transportFactory: () => ({
            complete: async (req) => ({
              content: req.tools ? 'DONE' : '**This is a dry run.**\n- No model was asked.',
              toolCalls: [],
              usage: null,
              finishReason: 'stop',
              model: req.model,
            }),
          }),
        }),
      inject: [LLM_CONFIG, UsageLedger],
    });
  }
  const module = await (await builder.compile()).init();
  const agent = module.get(AgentService, { strict: false });
  const duck = module.get(DuckDbService, { strict: false });
  const llm = module.get(LlmClient, { strict: false });
  const ledger = module.get(UsageLedger, { strict: false });
  const config = module.get<LlmConfig>(LLM_CONFIG, { strict: false });
  const query = (sql: string) => duck.withConnection((db) => db.all<Record<string, unknown>>(sql));

  const questions = JSON.parse(readFileSync(join(HERE, 'questions.json'), 'utf8')) as Question[];
  const keys = questions.flatMap((q) => q.turns.map((_, turn) => turnKey(q.id, turn)));
  const checkOf = (id: string, turn: number): Check | undefined =>
    CHECKS[turn === 0 ? id : turnKey(id, turn)];
  // Every query runs before any model call, so a broken one costs nothing.
  const rows: Record<string, ReadonlyArray<Record<string, unknown>>> = {};
  for (const sql of Object.values(CHECKS).flatMap(queriesOf)) rows[sql] ??= await query(sql);

  const matches = new Map<string, number>();
  for (const q of questions) {
    if (!q.match) continue;
    const [match] = await query(
      `SELECT m.match_id FROM matches m
       JOIN teams h ON h.team_id = m.home_team_id AND h.comp_season = m.comp_season
       JOIN teams a ON a.team_id = m.away_team_id AND a.comp_season = m.comp_season
       WHERE (h.name, a.name) IN (('${q.match[0]}', '${q.match[1]}'), ('${q.match[1]}', '${q.match[0]}'))
       ORDER BY m.match_date LIMIT 1`,
    );
    if (match) matches.set(q.id, Number(match['match_id']));
  }

  const counts = new AsyncLocalStorage<{ calls: number; strong: number; steps: string[] }>();
  const complete = llm.complete.bind(llm);
  llm.complete = async (request) => {
    const count = counts.getStore();
    const started = Date.now();
    const took = () =>
      `${request.role}/${request.kind} ${((Date.now() - started) / 1000).toFixed(1)}s`;
    const result = await complete(request).catch((e: unknown) => {
      count?.steps.push(`${took()} failed`);
      throw e;
    });
    if (count) {
      count.calls += 1;
      count.steps.push(`${took()} ${result.requestedModel}`);
      if (STRONG_MODELS.value.includes(result.requestedModel)) count.strong += 1;
    }
    return result;
  };

  const only = process.env['EVAL_REAL_ONLY'];
  const limit = process.env['EVAL_REAL_LIMIT'];
  const parallel = Number(process.env['EVAL_REAL_PARALLEL'] ?? CHAT_LIMITS.evalParallel.value);
  const limiter = new Limiter(parallel);
  const { stopped } = await runQuestions({
    questions,
    done: readAnswers(),
    only: only ? new Set(only.split(',').map((s) => s.trim())) : undefined,
    limit: limit ? Number(limit) : undefined,
    parallel,
    print: (line) => process.stdout.write(`${line}\n`),
    keep: (answer) => appendFileSync(RESULTS, `${JSON.stringify(answer)}\n`),
    // A write list with no strong model on it is a run that chose to do without them.
    stop: () =>
      !config.models.write.some((ref) => STRONG_MODELS.value.includes(ref.model)) ||
      [...strongLeft({ llm, ledger, config }).values()].some((n) => n > 0)
        ? null
        : "today's strong requests are used up",
    ask: async (q, messages) => {
      const id = matches.get(q.id);
      const count = { calls: 0, strong: 0, steps: [] };
      const started = Date.now();
      const result = await counts.run(count, () =>
        agent.withLoopDeps(
          (deps) =>
            runChat({
              ...deps,
              messages,
              context: id === undefined ? q.context : { ...q.context, id },
              focus: q.focus as ChatRequestDto['focus'],
              persona: q.persona,
            }),
          limiter,
        ),
      );
      return {
        ms: Date.now() - started,
        source: result.source,
        cause: result.fallbackCause,
        model: result.model,
        text: result.text,
        blocks: result.blocks.map((b) => b.type),
        calls: count.calls,
        strongCalls: count.strong,
        difficulty: result.difficulty,
        steps: count.steps,
      };
    },
  });

  const have = latest(readAnswers());
  const scored = keys.flatMap((key) => {
    const answer = have.get(key);
    const check = answer && checkOf(answer.id, answer.turn);
    return answer && check ? [{ answer, score: score(answer, check, rows as Rows) }] : [];
  });
  const report = summarise(scored, keys.length);
  writeFileSync(join(OUT, 'summary.md'), report);
  process.stdout.write(`\n${report}`);
  if (stopped) process.stdout.write(`\nStopped early: ${stopped}. Run it again to carry on.\n`);
  await module.close();
  expect(keys.filter((key) => !CHECKS[key.replace(/\.0$/, '')])).toEqual([]);
});
