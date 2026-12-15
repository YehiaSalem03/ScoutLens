import { Inject, Injectable, Logger } from '@nestjs/common';
import { TUNABLES } from '@scoutlens/shared';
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
import { runChat, type ChatLlm, type ChatResult } from './chat-loop';
import type { AgentDeps } from './tools';
import type { ChatEvent, ChatRequestDto, ChatResponse } from './chat.schemas';
import { buildFollowUps } from './follow-ups';
import { personaSuffix } from './personas';

/**
 * POST /ai/chat's service: wires the read-only services into the loop and maps its result.
 *
 * Design position: no chat is stored (no accounts, PLAN section 4 "not ported": chat_memory). The
 * state of a turn lives in the loop and dies with it, so there is nothing to leak between users.
 * Concurrency is bounded because one turn can make up to six sequential model calls.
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
  ) {}

  async chat(body: ChatRequestDto): Promise<ChatResponse> {
    const result = await this.withLoopDeps((deps) =>
      runChat({
        ...deps,
        messages: body.messages,
        context: body.context,
        focus: body.focus,
        mode: { systemSuffix: personaSuffix(body.persona) },
        logger: { warn: (m) => this.logger.warn(m), log: (m) => this.logger.log(m) },
      }),
    );
    const asked = body.messages.at(-1)?.content ?? '';
    return toResponse(result, buildFollowUps(result.facts, body.persona, asked));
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
    try {
      const result = await this.withLoopDeps((deps) =>
        runChat({
          ...deps,
          messages: body.messages,
          context: body.context,
          focus: body.focus,
          mode: {
            systemSuffix: personaSuffix(body.persona),
            aborted,
            onStep: (step) => {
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
          },
          logger: { warn: (m) => this.logger.warn(m), log: (m) => this.logger.log(m) },
        }),
      );
      const asked = body.messages.at(-1)?.content ?? '';
      emit({
        type: 'answer',
        response: toResponse(result, buildFollowUps(result.facts, body.persona, asked)),
      });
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
        },
        names,
      }),
    );
  }
}

/** `followUps` is chat's; investigate answers carry none. */
export function toResponse(r: ChatResult, followUps: string[] = []): ChatResponse {
  const ai = r.source === 'ai';
  return {
    insight_source: r.source,
    insight_basis: r.basis,
    text: r.text,
    template: r.template,
    facts: r.facts,
    caveats: r.caveats,
    available: r.available,
    reason: r.reason,
    evidenced: ai && r.facts.length > 0,
    tools_used: r.toolsUsed,
    cards: r.cards,
    rounds: r.rounds,
    kind: r.kind,
    follow_ups: followUps,
  };
}
