/**
 * Fact registry types: how a model is allowed to mention a figure or a name.
 *
 * Design position: a model never types a number or a proper name. It writes
 * `{f12}`, and the server substitutes the fact's `display`. A fact binds the
 * value, the entity it belongs to and the evidence it came from, which closes
 * the gap a numeric-only check leaves open (a real number attached to the
 * wrong player).
 */
import { z } from 'zod';
import { BANDS, TRENDS } from './bands';

export const FACT_KINDS = [
  'number',
  'player',
  'team',
  'metric',
  'competition',
  /** A contributor to a change, citable by a causal sentence (validator rule 5). */
  'cause',
  /** A recommended action, citable by a recommendation sentence (validator rule 7). */
  'action',
] as const;
export type FactKind = (typeof FACT_KINDS)[number];

export const FactEvidenceSchema = z
  .object({
    /** Card the figure came from, as `card_id`. */
    cardRef: z.string().min(1).optional(),
    /** Tool-call handle (`q1`, `q2`, ...) the figure came from. */
    toolHandle: z.string().min(1).optional(),
    /** Field within the card or tool result. */
    field: z.string().min(1),
  })
  .refine((e) => e.cardRef !== undefined || e.toolHandle !== undefined, {
    message: 'evidence must name a card or a tool handle',
  });

export const FactSchema = z.object({
  /** Registry id, `f` followed by digits. */
  id: z.string().regex(/^f\d+$/),
  kind: z.enum(FACT_KINDS),
  /** The raw value: a number, or the entity's name for name facts. */
  value: z.union([z.number(), z.string()]),
  /** Prose-ready rendering substituted for the placeholder, e.g. "0.42" or "Jamie Vardy". */
  display: z.string().min(1),
  unit: z.string().optional(),
  entityId: z.string().optional(),
  evidence: FactEvidenceSchema,
  /** Metric the figure measures, when it came from a metric row. */
  metricId: z.string().optional(),
  /** Direction-adjusted percentile band of the metric row the figure belongs to. */
  band: z.enum(BANDS).optional(),
  /** Which way a change moved, as sign times polarity (a rise in fouls is declining). */
  trend: z.enum(TRENDS).optional(),
  /** Polarity of the metric, so a comparison can be read as better or worse. */
  polarity: z.enum(['higher_better', 'lower_better', 'neutral']).optional(),
  /** True when the player has too few minutes for this metric to be reliable. */
  lowSample: z.boolean().optional(),
});
export type Fact = z.infer<typeof FactSchema>;

/** Any `{token}` in model output. Deliberately broad so a malformed id is caught as unknown, not ignored. */
export const PLACEHOLDER_PATTERN = /\{([^{}\s]+)\}/g;

/** Ids of every placeholder in `text`, in order, with duplicates. */
export function placeholderIds(text: string): string[] {
  return Array.from(text.matchAll(PLACEHOLDER_PATTERN), (m) => m[1] as string);
}
