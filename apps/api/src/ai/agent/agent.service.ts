import { Inject, Injectable, Logger } from '@nestjs/common';
import { TUNABLES } from '@scoutlens/shared';
import { APP_CONFIG } from '../../config/config.module';
import type { Env } from '../../config/env';
import { CompareService } from '../../compare/compare.service';
import { MatchesService } from '../../matches/matches.service';
import { PlayersService } from '../../players/players.service';
import { SearchService } from '../../search/search.service';
import { SimilarityService } from '../../similarity/similarity.service';
import { SquadLabService } from '../../squad-lab/squad-lab.service';
import { TeamsService } from '../../teams/teams.service';
import { LlmClient } from '../llm/llm-client';
import { KnownNamesService } from '../narration/known-names.service';
import { Limiter } from '../narration/limiter';
import type { KnownName } from '../grounding/validator';
import type { ToolTrace } from './agent-state';
import { servedResponse, SavedAnswers } from './answer-store';
import {
  runChat,
  type ChatFallbackCause,
  type ChatLlm,
  type ChatResult,
  type LoopMode,
} from './chat-loop';
import { replaySteps, savedPauseMs, type Pace } from './pace';
import type { AgentDeps } from './tools';
import type { ChatEvent, ChatRequestDto, ChatResponse } from './chat.schemas';
import { ScoutDataService } from './data/scout-data.service';

/**
 * POST /ai/chat's service: wires the read-only services into the loop and maps its result.
 *
 * Design position: no conversation is stored (no accounts, PLAN section 4 "not ported":
 * chat_memory). The state of a turn lives in the loop and dies with it. The one thing kept is a
 * checked answer to a first question (see answer-store), which is given again without a model call.
 * Concurrency is bounded because one turn can make several sequential model calls.
 */
@Injectable()
export class AgentService {
  private readonly logger = new Logger('ChatAgent');
  private readonly limiter = new Limiter(TUNABLES.ai.chatConcurrency.value);

  constructor(
    @Inject(LlmClient) private readonly llm: LlmClient,
    @Inject(KnownNamesService) private readonly names: KnownNamesService,
    @Inject(SearchService) private readonly search: SearchService,
    @Inject(PlayersService) private readonly players: PlayersService,
    @Inject(CompareService) private readonly compare: CompareService,
    @Inject(SimilarityService) private readonly similarity: SimilarityService,
    @Inject(TeamsService) private readonly teams: TeamsService,
    @Inject(SquadLabService) private readonly squadLab: SquadLabService,
    @Inject(MatchesService) private readonly matches: MatchesService,
    @Inject(ScoutDataService) private readonly data: ScoutDataService,
    @Inject(SavedAnswers) private readonly saved: SavedAnswers,
    @Inject(APP_CONFIG) private readonly env: Env,
  ) {}

  async chat(body: ChatRequestDto): Promise<ChatResponse> {
    const { response, ready } = await this.turn(body);
    if (ready) await this.pace(response);
    return response;
  }

  /** Gives a saved answer the pace of a live one (see pace.ts), unless the pause is off. */
  async pace(response: ChatResponse, pace: Pace = {}): Promise<void> {
    if (this.env.AI_SAVED_PAUSE) await replaySteps(response.tools_used, savedPauseMs(), pace);
  }

  /**
   * One turn: the saved answer when there is one, else the loop, whose checked first answer is
   * saved. `cause` says why no model's words are shown, for `ai:warm`; `ready` is true when the
   * saved answer was given without running the loop.
   */
  async turn(
    body: ChatRequestDto,
    mode: LoopMode = {},
  ): Promise<{ response: ChatResponse; cause: ChatFallbackCause | null; ready: boolean }> {
    const found = await this.saved.find(body);
    if (found?.serve && found.hit)
      return { response: servedResponse(found.hit), cause: null, ready: true };
    const result = await this.withLoopDeps((deps) =>
      runChat({
        ...deps,
        messages: body.messages,
        context: body.context,
        focus: body.focus,
        persona: body.persona,
        mode,
        logger: { warn: (m) => this.logger.warn(m), log: (m) => this.logger.log(m) },
      }),
    );
    const response = toResponse(result);
    if (found && result.source === 'ai') this.saved.save(found, body, result, response);
    // Asking a lighter answer's question again failed: the checked one still stands.
    else if (found?.hit)
      return { response: servedResponse(found.hit), cause: result.fallbackCause, ready: false };
    return { response, cause: result.fallbackCause, ready: false };
  }

  /**
   * The same turn as `chat`, reporting each tool call to `emit` as it happens. Only steps stream;
   * the answer is one event, after the grounding gates. `aborted` flips when the client is gone,
   * which stops the loop before its next model call.
   */
  async chatStream(
    body: ChatRequestDto,
    emit: (event: ChatEvent) => void,
    aborted: () => boolean,
  ): Promise<void> {
    emit({ type: 'start' });
    let n = 0;
    const progress = {
      aborted,
      onWriting: () => emit({ type: 'writing' }),
      onStep: (step: ToolTrace) => {
        n += 1;
        emit({
          type: 'step',
          n,
          tool: step.tool,
          handle: step.handle,
          ok: step.ok,
          note: step.note,
        });
      },
    };
    try {
      const { response, ready } = await this.turn(body, progress);
      if (ready) await this.pace(response, progress);
      emit({ type: 'answer', response });
    } catch (e) {
      this.logger.error(`streamed chat failed: ${String(e)}`);
      emit({ type: 'error', message: 'The analyst could not answer. Try again.' });
    }
  }

  /** The wiring both loops need (model, read-only services, known names), under the shared concurrency bound. */
  async withLoopDeps<T>(
    run: (deps: { llm: ChatLlm; deps: AgentDeps; names: readonly KnownName[] }) => Promise<T>,
    limiter: Limiter = this.limiter,
  ): Promise<T> {
    const names = await this.names.get();
    return limiter.run(() =>
      run({
        llm: this.llm,
        deps: {
          search: this.search,
          players: this.players,
          compare: this.compare,
          similarity: this.similarity,
          teams: this.teams,
          squadLab: this.squadLab,
          matches: this.matches,
          data: this.data,
        },
        names,
      }),
    );
  }
}

export function toResponse(r: ChatResult): ChatResponse {
  const ai = r.source === 'ai';
  return {
    insight_source: r.source,
    insight_basis: r.basis,
    text: r.text,
    template: r.template,
    facts: r.facts,
    ...(r.blocks.length > 0 ? { blocks: r.blocks } : {}),
    caveats: r.caveats,
    available: r.available,
    reason: r.reason,
    evidenced: ai && r.facts.length > 0,
    tools_used: r.toolsUsed,
    cards: r.cards,
    rounds: r.rounds,
    kind: r.kind,
    follow_ups: r.followUps,
  };
}
