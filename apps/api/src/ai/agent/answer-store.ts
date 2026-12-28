/**
 * Saved answers: a checked answer to a first question is kept on this machine and given again.
 *
 * Design position: the strong models allow few requests a day, and the same opening questions come
 * back. The key holds everything that reaches the model (the question, the persona, the page, the
 * card) plus the data version and the answer version, so a saved answer cannot go stale. Only
 * answers that passed the check are kept, and only to a first question, because a later one depends
 * on the conversation. A lighter model's answer is marked and asked again once a strong model is
 * free.
 *
 * The files live under DATA_DIR/ai_answers, one per data version, out of git because they hold
 * StatsBomb figures. The API, `ai:warm` and `ai:answers` share them: a write re-reads the file and
 * replaces it whole, and a read sees it once it changes. A folder that cannot be written (the API's
 * data mount can be read-only) keeps new answers in memory.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Inject, Injectable, Logger, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { INVESTIGATE_STARTERS } from '@scoutlens/shared';
import { z } from 'zod';
import { markNoModelNeeded } from '../../common/rate-limits';
import { APP_CONFIG } from '../../config/config.module';
import type { ChatResult } from './chat-loop';
import type { Env } from '../../config/env';
import { DataVersionService } from '../../data/data-version.service';
import { DuckDbService } from '../../data/duckdb.service';
import { CHAT_LIMITS, STRONG_MODELS } from '../limits';
import { LlmClient } from '../llm/llm-client';
import { sanitiseUserText } from '../narration/prompt';
import { lookupBrief, writerBrief } from './brief';
import { resolveComp } from './data/resolve';
import { DEFAULT_QUESTION, INVESTIGATE_BRIEF, INVESTIGATE_WRITING } from './investigate-loop';
import { investigateRequestSchema, type InvestigateRequestDto } from './investigate.schemas';
import { foldName, standingRequest, type Subjects } from './standing-questions';
import {
  chatRequestSchema,
  chatResponseSchema,
  type ChatRequestDto,
  type ChatResponse,
} from './chat.schemas';
import { difficultyOf, strongModelsFor } from './difficulty';
import { PERSONAS, personaLookup, personaSuffix } from './personas';

export const ANSWER_DIR = 'ai_answers';

const sha = (parts: unknown): string =>
  createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 16);

/**
 * Changes with the briefs by itself. Raise the number when the check, the tools or the answer's
 * shape change in a way that makes an earlier answer one we would no longer give.
 */
export const ANSWER_VERSION = sha([
  3,
  lookupBrief(),
  writerBrief(true),
  ...PERSONAS.map((p) => [personaLookup(p), personaSuffix(p)]),
]);

/** The same for investigations, which have a brief of their own. */
export const INVESTIGATE_VERSION = sha([1, ANSWER_VERSION, INVESTIGATE_BRIEF, INVESTIGATE_WRITING]);

/** Written by a model that is not one of the strong ones. Words written by code are not light. */
export function isLight(model: string | null): boolean {
  return model !== null && !STRONG_MODELS.value.includes(model);
}

export function normaliseQuestion(question: string): string {
  return sanitiseUserText(question)
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[\s.?!,;:\u2026]+$/, '')
    .trim();
}

/** The key of a request's saved answer, or null when its answer is never saved. */
export function answerKey(
  body: ChatRequestDto,
  dataVersion: string,
  answerVersion: string = ANSWER_VERSION,
): string | null {
  const [first, ...rest] = body.messages;
  if (!first || rest.length > 0 || first.role !== 'user') return null;
  const question = normaliseQuestion(first.content);
  if (!question) return null;
  // No context and the home page are asked the same way.
  const page = body.context ?? { view: 'home' as const };
  const focus = body.focus;
  return sha([
    question,
    body.persona ?? null,
    [page.view, page.id ?? null, [...(page.ids ?? [])].sort((a, b) => a - b), page.comp ?? null],
    focus
      ? [
          focus.card_id,
          focus.title,
          focus.scope.view,
          focus.scope.id ?? null,
          [...(focus.scope.ids ?? [])].sort((a, b) => a - b),
          focus.scope.comp ?? null,
          focus.scope.window ?? null,
        ]
      : null,
    dataVersion,
    answerVersion,
  ]);
}

/** The key of an investigation's saved answer. An empty box asks the question it shows as a hint. */
export function investigateKey(body: InvestigateRequestDto, dataVersion: string): string {
  return sha([
    'investigate',
    body.team_id,
    body.comp ?? null,
    normaliseQuestion(body.question?.trim() || INVESTIGATE_STARTERS[0]),
    dataVersion,
    INVESTIGATE_VERSION,
  ]);
}

const storedSchema = z.object({
  id: z.string(),
  question: z.string(),
  persona: z.string().nullable(),
  /** The page and card it was asked on, for `ai:answers list`. */
  page: z.string(),
  model: z.string().nullable(),
  light: z.boolean(),
  saved_at: z.string(),
  answer_version: z.string(),
  response: chatResponseSchema,
});
export type StoredAnswer = z.infer<typeof storedSchema>;

type Entries = Map<string, StoredAnswer>;

export class AnswerStore {
  /** Answers that could not be written, per data version. */
  private readonly memory = new Map<string, Entries>();
  private readonly files = new Map<string, { stamp: string; entries: Entries }>();
  private warned = false;

  constructor(
    private readonly dir: string | null,
    private readonly maxEntries: number = CHAT_LIMITS.savedAnswers.value,
    private readonly warn: (message: string) => void = () => undefined,
  ) {}

  private path(version: string): string | null {
    return this.dir === null
      ? null
      : join(this.dir, `${version.replace(/[^\w.-]/g, '_').slice(0, 80)}.json`);
  }

  /** The file's entries, read again only when it has changed. A bad entry is left out. */
  private read(version: string): Entries {
    const path = this.path(version);
    if (path === null) return new Map();
    try {
      const { mtimeMs, size } = statSync(path);
      const stamp = `${mtimeMs}:${size}`;
      const known = this.files.get(path);
      if (known?.stamp === stamp) return known.entries;
      const raw = JSON.parse(readFileSync(path, 'utf8')) as { answers?: unknown[] };
      const entries: Entries = new Map();
      for (const item of raw.answers ?? []) {
        const parsed = storedSchema.safeParse(item);
        if (parsed.success) entries.set(parsed.data.id, parsed.data);
      }
      this.files.set(path, { stamp, entries });
      return entries;
    } catch {
      // No file yet, or one that cannot be read: nothing is saved.
      return new Map();
    }
  }

  private write(version: string, entries: Entries): boolean {
    const path = this.path(version);
    if (path === null) return false;
    const text = JSON.stringify({ answers: [...entries.values()] });
    const tmp = `${path}.${process.pid}.tmp`;
    try {
      mkdirSync(this.dir as string, { recursive: true });
      writeFileSync(tmp, text, 'utf8');
      try {
        renameSync(tmp, path);
      } catch {
        // Windows refuses the rename while another process has the file open.
        writeFileSync(path, text, 'utf8');
        unlinkSync(tmp);
      }
      this.files.delete(path);
      return true;
    } catch (e) {
      try {
        unlinkSync(tmp);
      } catch {
        // nothing to clean up
      }
      if (!this.warned) {
        this.warned = true;
        this.warn(`Saved answers stay in memory only: ${(e as Error).message}`);
      }
      return false;
    }
  }

  get(version: string, id: string): StoredAnswer | undefined {
    return this.memory.get(version)?.get(id) ?? this.read(version).get(id);
  }

  list(version: string): StoredAnswer[] {
    return [...new Map([...this.read(version), ...(this.memory.get(version) ?? [])]).values()];
  }

  put(version: string, answer: StoredAnswer): void {
    const entries = new Map(this.read(version));
    const held = this.memory.get(version) ?? new Map<string, StoredAnswer>();
    for (const [id, entry] of [...held, [answer.id, answer] as const]) {
      // Re-inserted, so the oldest is always first.
      entries.delete(id);
      entries.set(id, entry);
    }
    while (entries.size > this.maxEntries) {
      entries.delete(entries.keys().next().value as string);
    }
    if (this.write(version, entries)) {
      this.memory.delete(version);
      return;
    }
    held.delete(answer.id);
    held.set(answer.id, answer);
    while (held.size > this.maxEntries) held.delete(held.keys().next().value as string);
    this.memory.set(version, held);
  }

  /** True when the answer existed and is gone. */
  forget(version: string, id: string): boolean {
    const inMemory = this.memory.get(version)?.delete(id) ?? false;
    const entries = new Map(this.read(version));
    if (!entries.delete(id)) return inMemory;
    return this.write(version, entries);
  }
}

export interface Found {
  id: string;
  version: string;
  hit: StoredAnswer | null;
  /** The hit answers the request as it is: no model is called. */
  serve: boolean;
}

/** The answer a saved entry gives: marked as saved, with no model call behind it. */
export function servedResponse(entry: StoredAnswer): ChatResponse {
  return { ...entry.response, saved: true, rounds: 0 };
}

function pageName(body: ChatRequestDto): string {
  const page = body.context ?? { view: 'home' };
  const ids = page.ids?.length ? page.ids : page.id !== undefined ? [page.id] : [];
  const card = body.focus ? ` card ${body.focus.card_id}` : '';
  return `${[page.view, ...ids].join(' ')}${card}`;
}

/** Who the questions can name: the players and teams of the season the pages show. */
async function readSubjects(duck: DuckDbService): Promise<Subjects> {
  return duck.withConnection(async (db) => {
    const comp = await resolveComp(db);
    const players = await db.all<{ player_id: number; name: string; nickname: string | null }>(
      `SELECT DISTINCT player_id, p.name, p.nickname
         FROM player_season s JOIN players p USING (player_id)
        WHERE s.comp_season = ? AND p.name IS NOT NULL`,
      [comp],
    );
    const teams = await db.all<{ team_id: number; name: string }>(
      `SELECT DISTINCT team_id, t.name FROM team_season s JOIN teams t USING (team_id)
        WHERE s.comp_season = ? AND t.name IS NOT NULL`,
      [comp],
    );
    const ids = new Map<string, Set<number>>();
    for (const p of players)
      for (const name of [p.name, p.nickname])
        if (name)
          ids.set(foldName(name), (ids.get(foldName(name)) ?? new Set()).add(Number(p.player_id)));
    return {
      comp,
      player: new Map(
        [...ids].flatMap(([name, [id, other]]) =>
          id !== undefined && other === undefined ? [[name, id] as const] : [],
        ),
      ),
      team: new Map(teams.map((t) => [foldName(t.name), { id: Number(t.team_id), name: t.name }])),
    };
  });
}

/** The store, wired to the data version and the model lanes. */
@Injectable()
export class SavedAnswers {
  private readonly logger = new Logger('SavedAnswers');
  private readonly store: AnswerStore;
  private subjects: { version: string; read: Promise<Subjects> } | undefined;

  constructor(
    @Inject(APP_CONFIG) private readonly env: Env,
    @Inject(LlmClient) private readonly llm: LlmClient,
    @Inject(DataVersionService) private readonly dataVersion: DataVersionService,
    @Inject(DuckDbService) private readonly duck: DuckDbService,
  ) {
    this.store = new AnswerStore(
      join(resolve(env.DATA_DIR), ANSWER_DIR),
      CHAT_LIMITS.savedAnswers.value,
      (m) => this.logger.warn(m),
    );
  }

  private async version(): Promise<string | null> {
    if (!this.env.AI_ENABLED) return null;
    try {
      return await this.dataVersion.get();
    } catch {
      return null;
    }
  }

  private subjectsOf(version: string): Promise<Subjects> {
    if (this.subjects?.version !== version) {
      const read = readSubjects(this.duck);
      this.subjects = { version, read };
      read.catch((e: unknown) => {
        this.subjects = undefined;
        this.logger.warn(`The names for the prepared answers could not be read: ${String(e)}`);
      });
    }
    return (this.subjects as { read: Promise<Subjects> }).read;
  }

  private lookUp(version: string, id: string, question: string): Found {
    const hit = this.store.get(version, id) ?? null;
    // Only a model that would write the new answer counts: another one being free changes nothing.
    const better = strongModelsFor(difficultyOf(question, '', 0));
    const serve = hit !== null && !(hit.light && this.llm.freeNow('write', better));
    return { id, version, hit, serve };
  }

  /** Null when this request has no saved answer and never will. */
  async find(body: ChatRequestDto): Promise<Found | null> {
    const version = await this.version();
    if (version === null) return null;
    const asked = body.messages.at(-1)?.content ?? '';
    // A question the app itself offers has one answer, wherever it was pressed.
    const subjects = await this.subjectsOf(version).catch(() => null);
    const standing = subjects && standingRequest(body, subjects);
    const prepared = standing && answerKey(standing, version);
    if (prepared) {
      const found = this.lookUp(version, prepared, asked);
      if (found.hit) return found;
    }
    // A new answer is filed under the request as it was asked, because it may lean on its page.
    const id = answerKey(body, version);
    return id === null ? null : this.lookUp(version, id, asked);
  }

  async findInvestigation(body: InvestigateRequestDto): Promise<Found | null> {
    const version = await this.version();
    if (version === null) return null;
    // The team page always names its season; the one the app opens on is the same as none.
    const subjects = await this.subjectsOf(version).catch(() => null);
    const same = body.comp !== undefined && body.comp === subjects?.comp;
    const id = investigateKey(same ? { ...body, comp: undefined } : body, version);
    return this.lookUp(version, id, body.question ?? DEFAULT_QUESTION);
  }

  save(
    found: Found,
    body: ChatRequestDto,
    { model, difficulty }: Pick<ChatResult, 'model' | 'difficulty'>,
    response: ChatResponse,
  ): void {
    this.store.put(found.version, {
      id: found.id,
      question: body.messages[0]?.content ?? '',
      persona: body.persona ?? null,
      page: pageName(body),
      model,
      // An easy question is not asked again of a strong model.
      light: isLight(model) && difficulty !== 'easy',
      saved_at: new Date().toISOString(),
      answer_version: ANSWER_VERSION,
      response,
    });
  }

  saveInvestigation(
    found: Found,
    body: InvestigateRequestDto,
    model: string | null,
    response: ChatResponse,
  ): void {
    this.store.put(found.version, {
      id: found.id,
      question: body.question?.trim() || DEFAULT_QUESTION,
      persona: null,
      page: `investigate ${body.team_id}`,
      model,
      light: isLight(model),
      saved_at: new Date().toISOString(),
      answer_version: INVESTIGATE_VERSION,
      response,
    });
  }

  /** The answers of the loaded data, those of an older answer version left out. */
  async list(): Promise<StoredAnswer[]> {
    const version = await this.dataVersion.get();
    return this.store
      .list(version)
      .filter((a) => [ANSWER_VERSION, INVESTIGATE_VERSION].includes(a.answer_version));
  }

  async forget(id: string): Promise<boolean> {
    return this.store.forget(await this.dataVersion.get(), id);
  }
}

/**
 * Runs before the guards, so that a question a saved answer covers is not counted against the
 * visitor's daily questions. The body is not validated yet; a bad one is left to the route.
 */
@Injectable()
export class SavedAnswerMiddleware implements NestMiddleware {
  constructor(@Inject(SavedAnswers) private readonly saved: SavedAnswers) {}

  async use(req: Request, _res: Response, next: NextFunction): Promise<void> {
    try {
      const chat = chatRequestSchema.safeParse(req.body);
      const team = investigateRequestSchema.safeParse(req.body);
      const found = chat.success
        ? await this.saved.find(chat.data)
        : team.success
          ? await this.saved.findInvestigation(team.data)
          : null;
      if (found?.serve) markNoModelNeeded(req);
    } catch {
      // Counting the question is the safe side.
    }
    next();
  }
}
