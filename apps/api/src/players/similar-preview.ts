/** Placeholder until phase 4a ships the similarity engine; the card exists so the profile layout is final. */
import { CardBuilder } from '../cards/card';
import type { PlayerCtx } from './context';

export function buildSimilarPreview(_ctx: PlayerCtx): CardBuilder {
  return new CardBuilder({
    id: 'similar_preview',
    title: 'Similar players',
    type: 'table',
    subtitle: 'Closest profiles in the same position group',
    emptyReason: 'Similarity is not available yet: it is built in a later phase of the project.',
  });
}
