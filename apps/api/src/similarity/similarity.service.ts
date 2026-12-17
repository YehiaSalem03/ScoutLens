/**
 * Player similarity: nearest neighbours in the z-scored per-90 space of one position group.
 *
 * Design position: all scoring happens here over precomputed `player_vector` rows (the API
 * never clusters or fits anything); the position group is a hard boundary, because a
 * striker's vector and a goalkeeper's do not even share dimensions. Filters run in memory over
 * the group's rows (a few hundred) so that the unmatched-because-of-unknown-age count can be
 * reported. Where a request cannot be honoured (no profile, `otherCompsOnly` with one
 * competition) the response says so with a reason and a 200: a missing profile is a data
 * state the screen must explain, not a client error.
 */
import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { TUNABLES, type PositionGroupId } from '@scoutlens/shared';
import { DuckDbService, type Db } from '../data/duckdb.service';
import type { SimilarQuery, SimilarResult } from './similarity.schemas';
import {
  dimensionWeights,
  explainPair,
  flatWeights,
  roundScore,
  weightedCosine,
} from './similarity.math';
import { readDims, VECTOR_SELECT, type VectorRow } from './vector-layout';

const MIN_MINUTES_NOTE = `${TUNABLES.metrics.minMinutesLeague.value} minutes in a league season or ${TUNABLES.metrics.minMinutesTournament.value} in a tournament`;

@Injectable()
export class SimilarityService {
  constructor(@Inject(DuckDbService) private readonly duck: DuckDbService) {}

  similar(playerId: number, query: SimilarQuery): Promise<SimilarResult> {
    return this.duck.withConnection((db) => this.run(db, playerId, query));
  }

  private async run(db: Db, playerId: number, q: SimilarQuery): Promise<SimilarResult> {
    const [player] = await db.all<{ name: string; nickname: string | null }>(
      'SELECT name, nickname FROM players WHERE player_id = ?',
      [playerId],
    );
    const seasons = player
      ? await db.all<{
          comp_season: string;
          position_group: PositionGroupId | null;
          has_vector: boolean;
        }>(
          `SELECT ps.comp_season, arg_max(ps.position_group, ps.minutes) AS position_group,
                  EXISTS (SELECT 1 FROM player_vector v WHERE v.player_id = ps.player_id AND v.comp_season = ps.comp_season) AS has_vector
           FROM player_season ps WHERE ps.player_id = ? GROUP BY ps.comp_season, ps.player_id
           ORDER BY has_vector DESC, sum(ps.minutes) DESC, ps.comp_season`,
          [playerId],
        )
      : [];
    if (!player || seasons.length === 0)
      throw new NotFoundException(`No player with id ${playerId}.`);
    const season = q.comp ? seasons.find((s) => s.comp_season === q.comp) : seasons[0];
    if (!season)
      throw new NotFoundException(
        `Player ${playerId} has no minutes in competition-season "${q.comp}".`,
      );

    const [loaded] = await db.all<{ n: number }>('SELECT count(*)::INTEGER AS n FROM competitions');
    const loadedComps = loaded?.n ?? 0;
    const requested = q.otherCompsOnly === 'true';
    const otherAvailable = loadedComps >= 2;
    const otherComps = {
      requested,
      available: otherAvailable,
      applied: requested && otherAvailable,
      reason: otherAvailable
        ? null
        : // Developer pointer: more competitions are added with docs/DATA_EXPANSION.md.
          'Only one competition-season is loaded, so there is no other competition to search.',
    };
    const base = {
      player_id: playerId,
      name: player.name,
      nickname: player.nickname,
      comp_season: season.comp_season,
      position_group: season.position_group,
      role_id: null,
      role_label: null,
      method: 'weighted_cosine' as const,
      dimensions: 0,
      pool_size: 0,
      filters: {
        max_age: q.maxAge ?? null,
        max_minutes: q.maxMinutes ?? null,
        limit: q.limit,
        other_comps_only: otherComps,
      },
      results: [],
      caveats: [],
    };

    const [target] = await db.all<VectorRow>(
      `${VECTOR_SELECT} WHERE v.player_id = ? AND v.comp_season = ?`,
      [playerId, season.comp_season],
    );
    if (!target) {
      return {
        ...base,
        available: false,
        reason: `No similarity profile: the player has not reached ${MIN_MINUTES_NOTE} in ${season.comp_season}, so per-90 figures are not published for them.`,
      };
    }
    const dims = await readDims(db, target.position_group);
    if (target.z.length !== dims.length) {
      return {
        ...base,
        position_group: target.position_group,
        available: false,
        reason: `The stored profile has ${target.z.length} dimensions but the metric catalog defines ${dims.length}: rebuild the data (pnpm data:build).`,
      };
    }

    // The whitened vector when the build applied the exported whitening to this group, else the weighted z.
    const whitened = target.zw !== null && target.zw.length === dims.length;
    const method = whitened ? ('noise_whitened_cosine' as const) : ('weighted_cosine' as const);
    const weights = whitened
      ? flatWeights(dims.length)
      : dimensionWeights(target.position_group, dims);
    const vectorOf = (r: VectorRow): number[] | null => (whitened ? r.zw : r.z);
    const group = await db.all<VectorRow>(
      `${VECTOR_SELECT} WHERE v.position_group = ? AND v.player_id <> ?`,
      [target.position_group, playerId],
    );
    const caveats: string[] = [];

    let pool = group.filter(
      (c) => c.z.length === dims.length && vectorOf(c)?.length === dims.length,
    );
    if (otherComps.applied) pool = pool.filter((c) => c.comp_season !== target.comp_season);
    if (q.maxMinutes !== undefined) pool = pool.filter((c) => c.minutes <= q.maxMinutes!);
    if (q.maxAge !== undefined) {
      const unknown = pool.filter((c) => c.age_at_start === null).length;
      pool = pool.filter((c) => c.age_at_start !== null && c.age_at_start <= q.maxAge!);
      if (unknown > 0)
        caveats.push(
          `${unknown} candidate(s) with an unknown age were left out because a maximum age was set; ages come from Wikidata and are never guessed.`,
        );
    }
    if (loadedComps >= 2) {
      caveats.push(
        'z-scores are pooled across every loaded competition-season, so a cross-league comparison also reflects differences in league style and level.',
      );
    }

    // One row per player: the best-scoring season, so a player who appears twice is not listed twice.
    const best = new Map<number, { row: VectorRow; score: number }>();
    for (const c of pool) {
      const score = weightedCosine(vectorOf(target) as number[], vectorOf(c) as number[], weights);
      const seen = best.get(c.player_id);
      if (!seen || score > seen.score) best.set(c.player_id, { row: c, score });
    }
    const ranked = [...best.values()].sort(
      (a, b) =>
        b.score - a.score ||
        a.row.name.localeCompare(b.row.name) ||
        a.row.player_id - b.row.player_id,
    );
    const results = ranked.slice(0, q.limit).map(({ row, score }) => {
      const e = explainPair(dims, target.z, row.z);
      return {
        player_id: row.player_id,
        name: row.name,
        nickname: row.nickname,
        comp_season: row.comp_season,
        competition_name: row.competition_name,
        team_id: row.team_id,
        team_name: row.team_name,
        position_group: row.position_group,
        role_id: row.role_id,
        role_label: row.role_label,
        age_at_start: row.age_at_start,
        minutes: row.minutes,
        score: roundScore(score),
        shared_strengths: e.shared_strengths,
        biggest_difference: e.biggest_difference,
      };
    });
    if (results.length === 0) caveats.push('No neighbours match these filters.');

    return {
      ...base,
      position_group: target.position_group,
      role_id: target.role_id,
      role_label: target.role_label,
      available: true,
      reason: null,
      method,
      dimensions: dims.length,
      pool_size: ranked.length,
      results,
      caveats,
    };
  }
}
