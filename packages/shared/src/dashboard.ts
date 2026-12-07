/**
 * A dashboard is a list of cards plus an honest account of what happened
 * while building them: which cards failed (named, not hidden), and how many
 * actually responded to the requested window.
 */
import { z } from 'zod';
import { CardSchema, PERIOD_SCOPES } from './card';
import { WindowDescriptorSchema } from './windows';

export const DashboardSchema = z
  .object({
    view: z.string(),
    charts: z.array(CardSchema),
    /** Ids of cards whose builder threw. The rest of the page still renders. */
    failed_charts: z.array(z.string()),
    has_data: z.boolean(),
    period: WindowDescriptorSchema.nullable(),
    /** Lets the UI say "3 of 7 cards respond to this window" instead of implying every figure moved. */
    period_applied_to: z.number().int().min(0),
    period_scopes: z.array(z.enum(PERIOD_SCOPES)),
  })
  .superRefine((dash, ctx) => {
    const filtered = dash.charts.filter((c) => c.period_scope === 'filtered').length;
    if (dash.period_applied_to !== filtered) {
      ctx.addIssue({
        code: 'custom',
        path: ['period_applied_to'],
        message: `period_applied_to (${dash.period_applied_to}) must equal the number of filtered cards (${filtered})`,
      });
    }
  });

export type Dashboard = z.infer<typeof DashboardSchema>;
