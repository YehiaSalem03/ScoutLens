import { lookupGlossary } from '@scoutlens/shared';
import { z } from 'zod';
import { ToolInputError, defineTool } from './types';

const schema = z.object({
  term: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .describe('The word or phrase to define, e.g. "field tilt", "PPDA", "xG difference".'),
});

/**
 * What a ScoutLens term means, from the shared glossary the info icons use. The answer cites the
 * definition as a placeholder, so it is grounded like any figure. A term the glossary does not
 * hold is a tool error, which tells the model it may answer as general football knowledge.
 */
export const defineTermTool = defineTool({
  name: 'define_term',
  description:
    'Look up what a ScoutLens term or metric means (field tilt, PPDA, xG, xT, xPts, percentile, per 90, rating...). Use it for "what does X mean". Not for tactics or rules in general.',
  schema,
  async run(args) {
    const hit = lookupGlossary(args.term);
    if (!hit)
      throw new ToolInputError(
        `No ScoutLens glossary entry for "${args.term}". If it is a general football idea (a tactic, a rule, a role), answer it yourself starting with GENERAL:, with no names and no statistics.`,
      );
    const { key, entry } = hit;
    return {
      title: `Defined ${entry.term}`,
      summary: `${entry.term}: ${entry.short}`,
      entities: [],
      cards: [],
      definitions: [{ key, term: entry.term, text: entry.short }],
      caveats: [],
    };
  },
});
