/**
 * The profile's "Similar players" card: the top neighbours from the similarity engine, so the
 * preview and the full /similar page always agree (one scoring path, no copy of it here).
 */
import { TUNABLES } from '@scoutlens/shared';
import { CardBuilder } from '../cards/card';
import type { PlayerCtx } from './context';

const COLUMNS = [
  { key: 'name', label: 'Player' },
  { key: 'team_name', label: 'Team' },
  { key: 'position', label: 'Role' },
  { key: 'similarity', label: 'Similarity' },
];

export async function buildSimilarPreview(ctx: PlayerCtx): Promise<CardBuilder> {
  const base = {
    id: 'similar_preview',
    title: 'Similar players',
    type: 'table' as const,
    subtitle: 'Closest profiles in the same position group',
  };
  const result = await ctx.similar(TUNABLES.similarity.defaultLimit.value);
  if (!result.available || result.results.length === 0) {
    return new CardBuilder({
      ...base,
      emptyReason: result.reason ?? 'No players with a similar profile were found.',
    });
  }
  const rows = result.results.map((r) => ({
    player_id: r.player_id,
    comp_season: r.comp_season,
    name: r.name,
    nickname: r.nickname,
    team_name: r.team_name,
    position: r.role_label ?? r.position_group,
    score: r.score,
    similarity: `${Math.round(r.score * 100)}%`,
  }));
  return new CardBuilder({
    ...base,
    rows,
    meta: { columns: COLUMNS, position_group: result.position_group, pool_size: result.pool_size },
  }).note(
    result.speed_counted
      ? `Compared against ${result.pool_size} players on ${result.dimensions - 1} per-90 metrics and speed on the ball.`
      : `Compared against ${result.pool_size} players on ${result.dimensions} per-90 metrics.`,
  );
}
