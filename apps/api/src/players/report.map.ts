/**
 * The one pitch map the report prints, chosen by position group: shots for attackers, touches for
 * defenders and midfielders, on-target shots faced for goalkeepers.
 *
 * Design position: shots and touches are the profile's own pitch cards. Shots faced use the filter
 * goals prevented is summed over, so the marks on the map and the sample in the table agree.
 */
import { TUNABLES, type Card, type PositionGroupId } from '@scoutlens/shared';
import { CardBuilder } from '../cards/card';
import type { Db } from '../data/duckdb.service';

export type ReportMapId = 'shot_map' | 'heatmap' | 'shots_faced';

export function reportMapId(group: PositionGroupId | null): ReportMapId {
  if (group === 'GK') return 'shots_faced';
  return group === 'CB' || group === 'FB' || group === 'DM_CM' ? 'heatmap' : 'shot_map';
}

/** Rows have the shot map's shape; coordinates are the shooter's, so the keeper's goal is at x = 120. */
export async function buildShotsFaced(db: Db, playerId: number, compSeason: string): Promise<Card> {
  const cap = TUNABLES.player.pitchMaxRows.value;
  const rows = await db.all<Record<string, unknown> & { total: number }>(
    `SELECT event_id::VARCHAR AS event_id, match_id::INTEGER AS match_id, minute,
            (SELECT e.idx FROM events e WHERE e.event_id = shots.event_id AND e.type = 'Shot')::INTEGER AS idx,
            x, y, xg, xgot, xg_why, outcome, is_goal, is_penalty, body_part, shot_type,
            (count(*) OVER ())::INTEGER AS total
     FROM shots
     WHERE gk_id = ? AND NOT is_penalty AND xgot IS NOT NULL
       AND match_id IN (SELECT match_id FROM matches WHERE comp_season = ?)
     ORDER BY xgot DESC, match_id, minute LIMIT ${cap}`,
    [playerId, compSeason],
  );
  const total = rows[0]?.total ?? 0;
  const points = rows.map(({ total: _t, ...rest }) => rest);
  const card = new CardBuilder({
    id: 'shots_faced',
    title: 'Shots on target faced',
    type: 'shot_map',
    subtitle: 'Shots on target faced, penalties left out; size is xG',
    rows: points,
    emptyReason: points.length
      ? null
      : 'No shots on target faced were recorded in this competition-season.',
    meta: {
      pitch: { length: 120, width: 80, frame: 'statsbomb', attacking: 'right' },
      comp_season: compSeason,
      total_rows: total,
      shown_rows: points.length,
      truncated: total > points.length,
      selection: 'highest post-shot xG first',
    },
  });
  if (total > points.length) {
    card.note(
      `Showing ${points.length} of ${total} (highest post-shot xG first); the rest are left out to keep the map readable.`,
    );
  }
  return card.toCard();
}
