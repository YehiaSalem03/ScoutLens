import { TUNABLES } from '@scoutlens/shared';
import type { Card } from '@scoutlens/shared';
import { z } from 'zod';
import { CardBuilder } from '../../../cards/card';
import { ACTION_LABEL } from '../../../players/vaep-card';
import { ToolInputError, defineTool, describePlayer } from './types';

const MAX = TUNABLES.player.topActions.value;

const schema = z.object({
  player_id: z.number().int().positive(),
  limit: z.number().int().min(1).max(MAX).optional(),
});

/**
 * The few actions that added the most possession value (VAEP) for a player in a season. Hard-capped at
 * `player.topActions` rows whatever the model asks, and each row carries only the action's kind, minute, opponent
 * and value: never coordinates or event ids, so the licensed per-action data cannot be listed through the assistant.
 */
export const topActionsTool = defineTool({
  name: 'top_actions',
  description: "A player's highest-value actions (VAEP) with minute and opponent.",
  schema,
  async run(args, deps) {
    const header = await deps.players.header(args.player_id);
    const found = await deps.players.topActions(
      args.player_id,
      args.limit ?? 5,
      header.comp_season,
    );
    if (found.length === 0)
      throw new ToolInputError(`${header.name} has no valued actions in this competition-season.`);
    const rows = found.slice(0, MAX).map((a, i) => ({
      label: `${ACTION_LABEL[a.action_type] ?? 'Action'} against ${a.opponent ?? 'the opponent'}, minute ${a.minute}`,
      value: Math.round(a.vaep * 1000) / 1000,
      unit: 'VAEP',
      rank: i + 1,
    }));
    const card: Card = new CardBuilder({
      id: 'top_actions',
      title: `Biggest actions of ${header.name}`,
      type: 'table',
      subtitle: 'Possession value (VAEP) of each action',
      rows,
      caveats: [
        'VAEP values an action by how it changed the chance of scoring or conceding in the next ten actions, so it also rewards what a teammate did next.',
      ],
    }).toCard();
    const descriptor = describePlayer(header.position_group, header.role_label);
    return {
      title: `Top actions for ${header.name}`,
      summary: `${header.name}: the ${rows.length} highest-value action${rows.length === 1 ? '' : 's'} of the season.`,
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
