import type { Card } from '@scoutlens/shared';
import { z } from 'zod';
import { CardBuilder } from '../../../cards/card';
import { SHOT_EXPLANATION_LIMIT } from '../../../players/players.service';
import { ToolInputError, defineTool, describePlayer } from './types';

const schema = z.object({
  player_id: z.number().int().positive().describe('Player id from search_players.'),
  pick: z
    .enum(['biggest_chance', 'biggest_miss', 'toughest_goal'])
    .optional()
    .describe('Which shots. Default biggest_chance.'),
  limit: z
    .number()
    .int()
    .min(1)
    .max(SHOT_EXPLANATION_LIMIT)
    .optional()
    .describe('How many, at most 3.'),
  comp: z.string().max(40).optional().describe('Competition-season id; default fullest.'),
});

const ORDINALS = ['First', 'Second', 'Third'];

/** The plain-words size of a log-odds contribution: how many times the odds of a goal it multiplies. */
function oddsFactor(logOdds: number): number {
  return Math.round(Math.exp(logOdds) * 100) / 100;
}

/**
 * Why a shot was worth the xG it got. The xG model is a logistic regression, so each feature's
 * contribution to the log-odds is exact; here the top few become registered figures ("a header
 * multiplies the odds by 0.7"), which is how the classical model and the grounded assistant meet.
 * Labels hold no digits (a digit in a label is one the model could type unchecked), and the rows
 * are capped at three shots with three reasons each.
 */
export const explainShotTool = defineTool({
  name: 'explain_shot',
  description:
    "Why a player's shots were worth their xG: the top reasons per shot (distance, angle, body part...). Use for 'why was this chance rated X'.",
  schema,
  async run(args, deps) {
    const header = await deps.players.header(args.player_id, args.comp);
    const pick = args.pick ?? 'biggest_chance';
    const shots = await deps.players.shotExplanations(
      args.player_id,
      pick,
      args.limit ?? 1,
      args.comp ?? header.comp_season,
    );
    if (shots.length === 0)
      throw new ToolInputError(
        `${header.name} has no explainable shots of that kind in this competition-season.`,
      );
    const rows = shots.flatMap((s, i) => {
      const nth = ORDINALS[i] ?? 'Next';
      const out: Array<Record<string, unknown>> = [];
      if (s.xg !== null)
        out.push({
          label: `${nth} shot, chance quality (xG)`,
          value: Math.round(s.xg * 100) / 100,
          unit: 'xG',
          outcome: s.outcome,
          minute: s.minute,
        });
      for (const f of s.why ?? []) {
        const detail = typeof f.v === 'string' ? `: ${f.v.toLowerCase()}` : '';
        out.push({
          label: `${nth} shot, ${f.label.toLowerCase()}${detail}`,
          value: oddsFactor(f.c),
          unit: 'times the odds of a goal',
        });
      }
      return out;
    });
    const card: Card = new CardBuilder({
      id: 'shot_explanation',
      title: 'Why these shots were worth their xG',
      type: 'table',
      subtitle: 'Each reason multiplies the odds of a goal, compared with a typical shot',
      rows,
      caveats: [
        'The reasons come from the logistic xG model and add up exactly; a value above one raises the chance, below one lowers it.',
      ],
      emptyReason: rows.length ? null : 'No explanation was stored for these shots.',
    }).toCard();
    const descriptor = describePlayer(header.position_group, header.role_label);
    return {
      title: `Shot explanations for ${header.name}`,
      summary: `${header.name}: ${shots.length} shot${shots.length === 1 ? '' : 's'} explained (${pick.replace(/_/g, ' ')}).`,
      entities: [
        {
          kind: 'player',
          id: header.player_id,
          name: header.name,
          ...(descriptor ? { descriptor } : {}),
        },
      ],
      cards: [card],
      caveats: card.caveats.slice(0, 2),
    };
  },
});
