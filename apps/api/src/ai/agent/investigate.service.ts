import { Inject, Injectable, Logger } from '@nestjs/common';
import { TUNABLES } from '@scoutlens/shared';
import { Limiter } from '../narration/limiter';
import { AgentService, toResponse } from './agent.service';
import { runInvestigate, DEFAULT_QUESTION } from './investigate-loop';
import type { InvestigateEvent } from './investigate.schemas';

/** Runs one investigation and reports each step to `emit` as it happens. */
@Injectable()
export class InvestigateService {
  private readonly logger = new Logger('Investigate');
  /** Apart from chat's: an investigation holds its slot for up to seven model calls. */
  private readonly limiter = new Limiter(TUNABLES.ai.investigateConcurrency.value);

  constructor(@Inject(AgentService) private readonly agent: AgentService) {}

  async run(
    body: { team_id: number; comp?: string | undefined; question?: string | undefined },
    emit: (event: InvestigateEvent) => void,
    aborted: () => boolean,
  ): Promise<void> {
    emit({
      type: 'start',
      team_id: body.team_id,
      question: body.question?.trim() || DEFAULT_QUESTION,
    });
    let n = 0;
    try {
      const result = await this.agent.withLoopDeps(
        (deps) =>
          runInvestigate({
            ...deps,
            teamId: body.team_id,
            comp: body.comp,
            question: body.question,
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
            logger: { warn: (m) => this.logger.warn(m), log: (m) => this.logger.log(m) },
          }),
        this.limiter,
      );
      emit({ type: 'answer', response: toResponse(result) });
    } catch (e) {
      this.logger.error(`investigation failed: ${String(e)}`);
      emit({
        type: 'error',
        message: 'The investigation failed. The Insights tab has the same match data.',
      });
    }
  }
}
