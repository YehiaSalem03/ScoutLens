import { Inject, Injectable } from '@nestjs/common';
import { CardAiService } from './narration/card-ai.service';
import type { NarrationResult } from './narration/narration.schemas';
import { buildWhyEvidence } from './narration/why-evidence';
import type { CardRef } from './narration/card-ai.service';

/**
 * "Ask why" on one card: the same grounded pipeline as narration, fed an evidence pack.
 *
 * Design position: the answer's reasons come from the card's own contributors (waterfall deltas,
 * ranked rows, series steps), registered as `cause` facts, so a causal sentence has something
 * legitimate to cite. When the model is off or rejected, the evidence-pack template is served:
 * "the largest contributors were ...".
 */
@Injectable()
export class AiWhyService {
  constructor(@Inject(CardAiService) private readonly cards: CardAiService) {}

  ask(ref: CardRef, question?: string): Promise<NarrationResult> {
    return this.cards.generate({
      feature: 'ask_why',
      ref,
      question,
      extend: (card, facts) => {
        const evidence = buildWhyEvidence(card, facts.subjectFactId, facts.registry);
        return {
          notes: evidence.notes,
          template: evidence.template,
          corpus: evidence.corpus,
          caveats: evidence.pack?.caveat ? [evidence.pack.caveat] : [],
          basis: evidence.pack?.basis ?? 'Computed from the card figures.',
        };
      },
    });
  }
}
