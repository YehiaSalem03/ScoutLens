/**
 * `ai:warm` and `ai:answers`: prepare the starter questions, and list or delete saved answers.
 *
 * Design position: it runs the app's own wiring without the HTTP server, so a prepared answer is
 * made and found exactly as a visitor's is. The strong models' day is small and people need some of
 * it, so preparing stops while each key still has a reserve. It waits for per-minute limits, skips
 * what a strong model already answered, and so picks up where it left off when run again.
 */
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { CHAT_PAGE_STARTERS, CHAT_PERSONA_STARTERS } from '@scoutlens/shared';
import { AgentService } from '../ai/agent/agent.service';
import { SavedAnswers } from '../ai/agent/answer-store';
import type { ChatRequestDto } from '../ai/agent/chat.schemas';
import { resolveComp } from '../ai/agent/data/resolve';
import { PERSONAS, type Persona } from '../ai/agent/personas';
import { CHAT_LIMITS, STRONG_MODELS } from '../ai/limits';
import { slotsOf, type LlmConfig } from '../ai/llm/config';
import { LlmClient } from '../ai/llm/llm-client';
import { LLM_CONFIG } from '../ai/llm/llm.module';
import { modelKey } from '../ai/llm/types';
import { UsageLedger } from '../ai/llm/usage-ledger';
import { AppModule } from '../app.module';
import { loadEnv } from '../config/env';
import { DuckDbService } from '../data/duckdb.service';

/** The persona the web uses on a team page until the reader picks another. */
const TEAM_PAGE_PERSONA: Persona = 'opposition';

/** The starters as the web sends them: the general ones, then each team page's. */
export function starterRequests(teamIds: readonly number[]): ChatRequestDto[] {
  const ask = (content: string) => [{ role: 'user' as const, content }];
  return [
    ...PERSONAS.flatMap((persona) =>
      CHAT_PERSONA_STARTERS[persona].map((q) => ({
        messages: ask(q),
        context: { view: 'home' as const },
        persona,
      })),
    ),
    ...teamIds.flatMap((id) =>
      CHAT_PAGE_STARTERS.team.map((q) => ({
        messages: ask(q),
        context: { view: 'team' as const, id },
        persona: TEAM_PAGE_PERSONA,
      })),
    ),
  ];
}

/** The teams of the season the pages show by default. */
export function teamIds(duck: DuckDbService): Promise<number[]> {
  return duck.withConnection(async (db) => {
    const rows = await db.all<{ team_id: number }>(
      'SELECT team_id FROM team_season WHERE comp_season = ? ORDER BY team_id',
      [await resolveComp(db)],
    );
    return rows.map((r) => Number(r.team_id));
  });
}

export interface WarmDeps {
  agent: Pick<AgentService, 'turn'>;
  saved: Pick<SavedAnswers, 'find'>;
  llm: Pick<LlmClient, 'freeNow' | 'spentForDay'>;
  ledger: Pick<UsageLedger, 'usedToday'>;
  config: LlmConfig;
  print: (line: string) => void;
  sleep?: (ms: number) => Promise<void>;
}

/** Strong requests left today, per key, over every strong model. */
export function strongLeft(deps: Pick<WarmDeps, 'llm' | 'ledger' | 'config'>): Map<string, number> {
  const { config, ledger, llm } = deps;
  const left = new Map<string, number>();
  for (const ref of config.models.write) {
    const provider = config.providers.find((p) => p.id === ref.provider);
    const limit = config.limits[modelKey(ref)];
    if (!STRONG_MODELS.value.includes(ref.model) || !provider || !limit) continue;
    const stop = Math.floor(limit.perDay * limit.stopFraction);
    for (const { slot } of slotsOf(provider)) {
      const lane = llm.spentForDay(slot, ref.model)
        ? 0
        : Math.max(0, stop - ledger.usedToday(slot, ref.model).requests);
      left.set(slot, (left.get(slot) ?? 0) + lane);
    }
  }
  return left;
}

/** True once a key is down to its reserve. A key the provider has closed has nothing to keep. */
export function reserveReached(left: ReadonlyMap<string, number>, reserve: number): boolean {
  const open = [...left.values()].filter((n) => n > 0);
  return open.length === 0 || open.some((n) => n <= reserve);
}

/** Waits for a strong model; a reason to stop when none will come. */
async function waitForStrong(
  deps: WarmDeps,
  sleep: (ms: number) => Promise<void>,
): Promise<string | null> {
  const step = CHAT_LIMITS.warmWaitMs.value;
  for (let waited = 0; ; waited += step) {
    if (reserveReached(strongLeft(deps), CHAT_LIMITS.warmStrongReserve.value))
      return "today's strong requests are down to the reserve";
    if (deps.llm.freeNow('write', STRONG_MODELS.value)) return null;
    if (waited >= CHAT_LIMITS.warmWaitMaxMs.value) return 'no strong model is free';
    await sleep(step);
  }
}

export interface WarmSummary {
  total: number;
  /** Already saved from a strong model. */
  ready: number;
  saved: number;
  /** Saved, but written by a lighter model; a later run asks again. */
  light: number;
  /** No model's words passed the check. */
  failed: number;
  /** Why the run ended before the last starter. */
  stopped: string | null;
}

export async function warmAnswers(
  deps: WarmDeps,
  requests: readonly ChatRequestDto[],
): Promise<WarmSummary> {
  const sleep = deps.sleep ?? ((ms) => new Promise<void>((r) => setTimeout(r, ms)));
  const summary: WarmSummary = {
    total: requests.length,
    ready: 0,
    saved: 0,
    light: 0,
    failed: 0,
    stopped: null,
  };
  for (const [i, body] of requests.entries()) {
    const found = await deps.saved.find(body);
    if (!found) {
      summary.stopped = 'AI is switched off or the data could not be read';
      break;
    }
    if (found.hit && !found.hit.light) {
      summary.ready += 1;
      continue;
    }
    summary.stopped = await waitForStrong(deps, sleep);
    if (summary.stopped) break;

    let cause = (await deps.agent.turn(body, { patient: true })).cause;
    const down = () => cause === 'unavailable' || cause === 'provider';
    for (let attempt = 1; attempt < CHAT_LIMITS.warmAttempts.value && down(); attempt += 1) {
      await sleep(CHAT_LIMITS.warmRetryMs.value);
      cause = (await deps.agent.turn(body, { patient: true })).cause;
    }
    if (down()) {
      summary.stopped = 'the models are not answering';
      break;
    }
    const hit = cause === null ? (await deps.saved.find(body))?.hit : null;
    const outcome = !hit ? 'failed' : hit.light ? 'light' : 'saved';
    summary[outcome] += 1;
    deps.print(
      `${i + 1}/${requests.length} ${outcome}: ${body.messages[0]?.content ?? ''}${
        body.context?.id === undefined ? '' : ` (team ${body.context.id})`
      }`,
    );
  }
  return summary;
}

const USAGE = 'Usage: ai:warm | ai:answers list | ai:answers forget <id>';

async function main([command = 'list', id]: string[]): Promise<number> {
  const print = (line: string) => process.stdout.write(`${line}\n`);
  if (!['warm', 'list', 'forget'].includes(command) || (command === 'forget' && !id)) {
    print(USAGE);
    return 2;
  }
  try {
    process.loadEnvFile('.env');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
  }
  const env = loadEnv({ ...process.env, LOG_LEVEL: 'warn' });
  const app = await NestFactory.createApplicationContext(AppModule.forRoot(env), {
    logger: ['error', 'warn'],
  });
  try {
    const saved = app.get(SavedAnswers, { strict: false });
    if (command === 'forget') {
      const gone = await saved.forget(id as string);
      print(gone ? `Deleted ${id}.` : `No saved answer ${id} could be deleted.`);
      return gone ? 0 : 1;
    }
    if (command === 'list') {
      const answers = await saved.list();
      for (const a of answers)
        print(
          `${a.id}  ${a.light ? 'light ' : 'strong'}  ${a.persona ?? '-'} / ${a.page}  ${a.question}`,
        );
      print(`${answers.length} saved answers.`);
      return 0;
    }
    const llm = app.get(LlmClient, { strict: false });
    const availability = llm.availability();
    if (!availability.available) {
      print(availability.reason ?? 'AI is not available.');
      return 1;
    }
    const deps: WarmDeps = {
      agent: app.get(AgentService, { strict: false }),
      saved,
      llm,
      ledger: app.get(UsageLedger, { strict: false }),
      config: app.get<LlmConfig>(LLM_CONFIG, { strict: false }),
      print,
    };
    const requests = starterRequests(await teamIds(app.get(DuckDbService, { strict: false })));
    const s = await warmAnswers(deps, requests);
    print(
      `${s.total} starters: ${s.ready} were ready, ${s.saved} saved, ${s.light} saved from a lighter model, ${s.failed} failed.`,
    );
    for (const [slot, n] of strongLeft(deps)) print(`${slot}: ${n} strong requests left today`);
    if (s.stopped) print(`Stopped early: ${s.stopped}. Run it again to carry on.`);
    return 0;
  } finally {
    await app.close();
  }
}

// The tests import the functions above; only the built script runs the command.
if (process.argv[1]?.endsWith('ai-answers.js')) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (err: unknown) => {
      console.error(err);
      process.exit(1);
    },
  );
}
