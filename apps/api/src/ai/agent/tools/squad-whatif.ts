import { z } from 'zod';
import { CardBuilder } from '../../../cards/card';
import { SLOT_IDS } from '../../../squad-lab/formation';
import { whatIfBodySchema } from '../../../squad-lab/squad-lab.schemas';
import { defineTool } from './types';

const schema = z.object({
  team_id: z.number().int().positive(),
  comp: z.string().max(40).optional(),
  slot: z
    .enum(SLOT_IDS as [string, ...string[]])
    .describe('Formation slot the outgoing player fills.'),
  outgoing_id: z.number().int().positive().describe('Player id of the player in that slot.'),
  incoming_id: z.number().int().positive().describe('Player id of the replacement.'),
  incoming_comp: z.string().max(40).optional(),
  minutes_share: z
    .number()
    .min(0)
    .max(1)
    .optional()
    .describe('Share of the slot minutes the incoming player plays. Default 1.'),
  finishing_regresses: z
    .boolean()
    .optional()
    .describe('Assume finishing returns to chance quality. Default false.'),
  adjustment: z
    .number()
    .min(0)
    .max(2)
    .optional()
    .describe('League-strength scale on the change; 1 = none. Default 1.'),
});

export const squadWhatIfTool = defineTool({
  name: 'run_squad_whatif',
  description:
    'Estimate what swapping one player for another does to a team expected goals for. An estimate with a range, never a prediction; expected goals against is not estimated. Chart via emit_chart: squad_whatif.',
  schema,
  async run(args, deps) {
    const body = whatIfBodySchema.parse({
      teamId: args.team_id,
      ...(args.comp ? { comp: args.comp } : {}),
      slot: args.slot,
      outgoingId: args.outgoing_id,
      incomingId: args.incoming_id,
      ...(args.incoming_comp ? { incomingComp: args.incoming_comp } : {}),
      minutesShare: args.minutes_share ?? 1,
      finishingRegresses: args.finishing_regresses ?? false,
      adjustment: args.adjustment ?? 1,
    });
    const r = await deps.squadLab.whatIf(body);
    const entities = [r.outgoing, r.incoming].flatMap((p) =>
      p ? [{ kind: 'player' as const, id: p.player_id, name: p.name }] : [],
    );
    const caveats = [
      r.caveat,
      ...r.assumptions,
      ...(r.delta ? [r.delta.xg_against.reason] : []),
      ...(r.range_reason ? [r.range_reason] : []),
    ];
    const kpis =
      r.available && r.current && r.projected && r.delta
        ? [
            {
              id: 'current',
              label: 'Current expected goals for per match',
              value: r.current.xg_for_per_match,
            },
            {
              id: 'projected',
              label: 'Projected expected goals for per match',
              value: r.projected.xg_for_per_match,
            },
            {
              id: 'delta',
              label: 'Change in expected goals for per match',
              value: r.delta.xg_for_per_match,
            },
            { id: 'goals', label: 'Change in goals over the season', value: r.delta.season_goals },
            ...(r.range
              ? [
                  {
                    id: 'low',
                    label: 'Low end of the season goals change',
                    value: r.range.season_goals_low,
                  },
                  {
                    id: 'high',
                    label: 'High end of the season goals change',
                    value: r.range.season_goals_high,
                  },
                ]
              : []),
          ]
        : [];
    const card = new CardBuilder({
      id: 'squad_whatif',
      title: 'Squad what-if estimate',
      type: 'kpi',
      subtitle: 'Estimate: expected goals for only',
      kpis,
      emptyReason: kpis.length === 0 ? (r.reason ?? 'No estimate was made.') : null,
    });
    return {
      title: r.available ? 'Squad what-if estimate' : 'Squad what-if: no estimate',
      summary:
        r.available && r.delta
          ? `Estimated change: ${r.delta.xg_for_per_match} expected goals for per match (${r.delta.season_goals} goals over the season). ${r.caveat}`
          : (r.reason ?? 'No estimate was made.'),
      entities,
      cards: [card.toCard()],
      caveats,
    };
  },
});
