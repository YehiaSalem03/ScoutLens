import { Inject, Injectable, Logger } from '@nestjs/common';
import { TUNABLES } from '@scoutlens/shared';
import { Limiter } from '../narration/limiter';
import { AgentService, toResponse } from './agent.service';
import type { ToolTrace } from './agent-state';
import { SavedAnswers, servedResponse } from './answer-store';
import { runInvestigate, DEFAULT_QUESTION } from './investigate-loop';
import type { InvestigateEvent, InvestigateRequestDto } from './investigate.schemas';

/**
 * Runs one investigation and reports each step to `emit` as it happens. A checked one is saved and
 * given again, with its steps, without a model call.
 */
@Injectable()
export class InvestigateService {
  private readonly logger = new Logger('Investigate');
  /** Apart from chat's: an investigation holds its slot for up to seven model calls. */
  private readonly limiter = new Limiter(TUNABLES.ai.investigateConcurrency.value);

  constructor(
    @Inject(AgentService) private readonly agent: AgentService,
    @Inject(SavedAnswers) private readonly saved: SavedAnswers,
  ) {}

  async run(
    body: InvestigateRequestDto,
    emit: (event: InvestigateEvent) => void,
    aborted: () => boolean,
  ): Promise<void> {
    emit({
      type: 'start',
      team_id: body.team_id,
      question: body.question?.trim() || DEFAULT_QUESTION,
    });
    let n = 0;
    const onStep = (step: ToolTrace) => {
      n += 1;
      emit({
        type: 'step',
        n,
        tool: step.tool,
        handle: step.handle,
        ok: step.ok,
        note: step.note,
      });
    };
    try {
      const found = await this.saved.findInvestigation(body);
      if (found?.serve && found.hit) {
        const response = servedResponse(found.hit);
        await this.agent.pace(response, { aborted, onStep });
        emit({ type: 'answer', response });
        return;
      }
      const result = await this.agent.withLoopDeps(
        (deps) =>
          runInvestigate({
            ...deps,
            teamId: body.team_id,
            comp: body.comp,
            question: body.question,
            aborted,
            onStep,
            logger: { warn: (m) => this.logger.warn(m), log: (m) => this.logger.log(m) },
          }),
        this.limiter,
      );
      const response = toResponse(result);
      if (found && result.source === 'ai')
        this.saved.saveInvestigation(found, body, result.model, response);
      emit({ type: 'answer', response });
    } catch (e) {
      this.logger.error(`investigation failed: ${String(e)}`);
      emit({
        type: 'error',
        message: 'The investigation failed. The Insights tab has the same match data.',
      });
    }
  }
}
