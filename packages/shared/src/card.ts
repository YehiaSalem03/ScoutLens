/**
 * The card envelope: the one shape every figure on every screen travels in.
 *
 * Design position: the envelope keeps the reference `to_dict` keys exactly, so
 * the frontend has one renderer per `type` and every card answers the same
 * questions: what is this, does it have data, if not why not, what limits the
 * figures, and which date window did it respond to.
 *
 * Two habits are enforced here rather than left to each builder:
 *
 * - **Nothing is silently empty.** A card with no data must say why
 *   (`empty_reason`). A blank panel is indistinguishable from a broken one.
 * - **A caveat is not an insight.** `caveats` qualify whether the number is
 *   the number at all (3 matches missing from the source); `insight`
 *   interprets it. They are separate fields so coverage notes never read as
 *   findings.
 */
import { z } from 'zod';
import { WindowDescriptorSchema } from './windows';

/**
 * Render shapes a card may declare. The first five are the reference set; the
 * rest are the football visuals (PLAN §1: pitch points go in `rows`, geometry
 * hints in `meta`, the envelope itself is unchanged).
 */
export const CHART_TYPES = [
  'bar',
  'line',
  'donut',
  'kpi',
  'table',
  'radar',
  'shot_map',
  'heatmap',
  'pass_map',
  'pass_network',
  'defensive_map',
  'xg_timeline',
  'waterfall',
  'percentile_bars',
] as const;
export type ChartType = (typeof CHART_TYPES)[number];

/**
 * How a card relates to the requested match window.
 *
 * Not cosmetic: a season radar is a snapshot of the whole season, so silently
 * accepting a "last 5" window and returning the same figure would tell the
 * user their filter worked when it did nothing. Cards declare which they are
 * and the UI says so.
 */
export const PERIOD_SCOPES = ['filtered', 'snapshot', 'unfiltered'] as const;
export type PeriodScope = (typeof PERIOD_SCOPES)[number];

/** Whether the insight sentence was computed or written by a model. */
export const INSIGHT_SOURCES = ['deterministic', 'ai'] as const;
export type InsightSource = (typeof INSIGHT_SOURCES)[number];

/** Loose on purpose: each `type` has its own row/series shape, owned by its builder and renderer. */
const RecordSchema = z.record(z.string(), z.unknown());

export const CardSchema = z
  .object({
    id: z.string().min(1),
    title: z.string().min(1),
    type: z.enum(CHART_TYPES),
    subtitle: z.string(),
    labels: z.array(z.string()),
    series: z.array(RecordSchema),
    kpis: z.array(RecordSchema),
    rows: z.array(RecordSchema),
    insight: z.string(),
    /** A card that has not been narrated is "deterministic", not unknown. */
    insight_source: z.enum(INSIGHT_SOURCES),
    insight_basis: z.string(),
    suggested_questions: z.array(z.string()),
    has_data: z.boolean(),
    /** Why the card is empty. Required whenever `has_data` is false. */
    empty_reason: z.string().nullable(),
    /** Limits on what the figures may be read to mean. Not insights. */
    caveats: z.array(z.string()),
    meta: RecordSchema,
    period_scope: z.enum(PERIOD_SCOPES),
    /** The window actually used, when one was. */
    period: WindowDescriptorSchema.nullable(),
  })
  .superRefine((card, ctx) => {
    const hasContent = card.series.length + card.kpis.length + card.rows.length > 0;
    if (card.has_data && !hasContent) {
      ctx.addIssue({
        code: 'custom',
        path: ['has_data'],
        message: 'has_data is true but series, kpis and rows are all empty',
      });
    }
    if (!card.has_data && !(card.empty_reason && card.empty_reason.trim().length > 0)) {
      ctx.addIssue({
        code: 'custom',
        path: ['empty_reason'],
        message: 'a card with no data must say why (empty_reason)',
      });
    }
    if (card.period_scope === 'filtered' && card.period === null) {
      ctx.addIssue({
        code: 'custom',
        path: ['period'],
        message: 'a filtered card must report the window it used',
      });
    }
  });

export type Card = z.infer<typeof CardSchema>;
