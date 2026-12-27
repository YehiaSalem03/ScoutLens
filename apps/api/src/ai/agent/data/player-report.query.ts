/**
 * Everything about one player, for `player_report`.
 *
 * Design position: the season figures are the stored rows the profile page reads, grouped by the
 * question they answer and limited to the metrics of the player's position. The season halves are
 * rebuilt from the match rows: minutes come from every match played and totals from the sparse
 * metric rows, so a match with none of an action still counts in the per 90.
 */
import { TUNABLES, metricById, ratingMetricIds } from '@scoutlens/shared';
import type { Db } from '../../../data/duckdb.service';
import { RATING_PLURALS } from '../../../players/rating-card';
import { similarQuerySchema } from '../../../similarity/similarity.schemas';
import {
  ageFigure,
  Entities,
  figure,
  inSentence,
  sampleNote,
  shownName,
  type DataOutcome,
} from './figures';
import type { Similar } from './rank-players.query';
import { playerRating } from './ratings';
import { findPlayer, type PlayerRow } from './resolve';

export interface PlayerReportArgs {
  name: string;
  comp?: string | undefined;
}

const GROUPS: Record<string, readonly string[]> = {
  scoring: ['np_goals', 'npxg', 'np_shots', 'box_touches', 'shot_placement'],
  creating: [
    'assists',
    'xa',
    'key_passes',
    'sca',
    'passes_into_box',
    'crosses',
    'cross_accuracy_pct',
  ],
  progressing: [
    'progressive_passes',
    'progressive_carries',
    'passes_into_final_third',
    'pass_completion_pct',
    'pass_completion_under_pressure_pct',
    'dribbles_completed',
    'dribble_success_pct',
    'dispossessed',
  ],
  defending: [
    'tackles_won',
    'tackles_won_padj',
    'interceptions',
    'interceptions_padj',
    'pressures',
    'counterpressures',
    'ball_recoveries',
    'blocks',
    'clearances',
    'dribbled_past',
  ],
  aerial: ['aerials_won', 'aerial_win_pct'],
  overall: ['vaep', 'xt_added', 'xg_chain', 'xg_buildup', 'gk_goals_prevented'],
};

/** What the two halves of the season are compared on, by position. */
const HALF_METRICS: Record<string, readonly string[]> = {
  GK: ['gk_goals_prevented'],
  CB: ['vaep', 'tackles_won', 'interceptions', 'progressive_passes'],
  FB: ['vaep', 'xa', 'tackles_won', 'interceptions'],
  DM_CM: ['np_goals', 'npxg', 'xa', 'vaep'],
  AM_W: ['np_goals', 'npxg', 'xa', 'vaep'],
  ST: ['np_goals', 'npxg', 'xa', 'vaep'],
};

const SIMILAR_SHOWN = 5;

interface MetricRow {
  metric_id: string;
  total: number | null;
  per90: number | null;
  percentile: number | null;
}

export async function playerReport(
  db: Db,
  args: PlayerReportArgs,
  similar: Similar,
): Promise<DataOutcome> {
  const found = await findPlayer(db, args.name, args.comp);
  if ('ambiguous' in found) return found.ambiguous;
  const p = found.player;
  const entities = new Entities();
  const caveats: string[] = [];
  const name = entities.player(p.player_id, shownName(p));
  const sample = sampleNote(p.minutes);
  if (sample)
    caveats.push(
      `${name} played under ${TUNABLES.metrics.minMinutesLeague.value} minutes, so there are no per 90 figures or ranks for them.`,
    );

  const rows = await db.all<MetricRow>(
    `SELECT metric_id, total, per90, percentile FROM player_season_metric
     WHERE comp_season = ? AND player_id = ?`,
    [p.comp_season, p.player_id],
  );
  const by = new Map(rows.map((r) => [r.metric_id, r]));
  const group = p.position_group;
  const rated = await playerRating(db, p, name);
  const primary = rated?.primary;
  const ratingStats = primary ? ratingMetricIds(primary.rating_group) : [];
  // A 6 or an 8 is ranked against that pool on the rating's stats, as on the player page.
  const narrow = primary && primary.rating_group !== 'CB' ? primary : undefined;
  const unlisted = ratingStats.filter((id) => !Object.values(GROUPS).some((g) => g.includes(id)));

  const groups: Record<string, Record<string, unknown>> = {};
  for (const [title, ids] of Object.entries(GROUPS)) {
    const figures: Record<string, unknown> = {};
    // Every stat behind the rating is listed, whether or not the report's own lists have it.
    for (const id of title === 'defending' ? [...ids, ...unlisted] : ids) {
      const m = by.get(id);
      const def = metricById(id);
      if (!m || !def || !group || !(def.groups.includes(group) || ratingStats.includes(id)))
        continue;
      const inPool = narrow?.metrics.get(id);
      const label = inSentence(def.label);
      const rate = def.kind === 'rate';
      // Under the minutes bar a count keeps only its season total.
      const f =
        rate || m.per90 !== null
          ? figure(rate ? m.total : m.per90, `${name} ${label}${rate ? '' : ' per 90'}`, def.unit, {
              percentile: inPool ? inPool.percentile : m.percentile,
              pool: inPool && RATING_PLURALS[narrow!.rating_group],
              sample,
              lower: def.polarity === 'lower_better',
            })
          : figure(m.total, `${name} ${label} in the season`, 'season total', { sample });
      if (f) figures[id] = f;
    }
    if (Object.keys(figures).length > 0) groups[title] = figures;
  }

  const goals = by.get('np_goals')?.total;
  const xg = by.get('npxg')?.total;
  const finishing =
    group !== 'GK' && goals !== null && goals !== undefined && xg !== null && xg !== undefined
      ? {
          non_penalty_goals: figure(goals, `${name} non-penalty goals`, 'goals', { sample }),
          non_penalty_xg: figure(xg, `${name} non-penalty xG`, 'xG', { sample }),
          goals_minus_xg: figure(goals - xg, `${name} goals minus xG`, 'goals against xG', {
            sample,
          }),
          note: 'Goals well above xG usually move back towards xG in later seasons.',
        }
      : null;

  const halves = await seasonHalves(db, p, name, by);
  const mostSimilar = await readSimilar(p, similar, entities, caveats);

  return {
    title: `Report on ${name}`,
    data: {
      name,
      team: entities.team(p.team_id, p.team),
      position: group,
      role: p.role,
      age: ageFigure(p.age, name),
      minutes: figure(p.minutes, `${name} minutes`, 'minutes'),
      matches: figure(p.matches, `${name} matches`, 'matches'),
      ...(sample ? { sample } : {}),
      ...(rated ? { position_rating: rated.field } : {}),
      percentiles_against: narrow
        ? `all midfielders, except where a figure names ${RATING_PLURALS[narrow.rating_group]}`
        : group
          ? `players in position ${group}`
          : null,
      metric_groups: groups,
      ...(finishing ? { finishing } : {}),
      ...(halves ? { season_halves: halves } : {}),
      ...(mostSimilar ? { most_similar: mostSimilar } : {}),
    },
    entities: entities.all(),
    caveats,
  };
}

async function seasonHalves(
  db: Db,
  p: PlayerRow,
  name: string,
  season: Map<string, MetricRow>,
): Promise<Record<string, unknown> | null> {
  // A metric the build did not compute has no season total, and must not read as zero.
  const ids = (HALF_METRICS[p.position_group ?? ''] ?? []).filter(
    (id) => (season.get(id)?.total ?? null) !== null,
  );
  const played = `WITH pm AS (
      SELECT pm.match_id, pm.minutes,
             CASE WHEN m.match_week <= (SELECT max(match_week) // 2 FROM matches WHERE comp_season = ?)
                  THEN 1 ELSE 2 END AS half
      FROM player_match pm JOIN matches m ON m.match_id = pm.match_id
      WHERE m.comp_season = ? AND pm.player_id = ? AND pm.minutes > 0 AND m.match_week IS NOT NULL
    )`;
  const params = [p.comp_season, p.comp_season, p.player_id];
  const minutes = await db.all<{ half: number; minutes: number }>(
    `${played} SELECT half::INTEGER AS half, sum(minutes)::DOUBLE AS minutes FROM pm GROUP BY half`,
    params,
  );
  if (minutes.length === 0) return null;
  const totals =
    ids.length === 0
      ? []
      : await db.all<{ half: number; metric_id: string; total: number }>(
          `${played}
           SELECT pm.half::INTEGER AS half, k.metric_id, sum(k.total)::DOUBLE AS total
           FROM pm JOIN player_match_metric k ON k.match_id = pm.match_id
           WHERE k.comp_season = ? AND k.player_id = ? AND k.metric_id IN (${ids.map(() => '?').join(', ')})
           GROUP BY pm.half, k.metric_id`,
          [...params, p.comp_season, p.player_id, ...ids],
        );
  const out: Record<string, unknown> = {};
  for (const [half, key, words] of [
    [1, 'first_half', 'first half of the season'],
    [2, 'second_half', 'second half of the season'],
  ] as const) {
    const played = minutes.find((m) => m.half === half)?.minutes;
    if (!played) continue;
    const sample = sampleNote(played, TUNABLES.metrics.minMinutesLeague.value / 2);
    const figures: Record<string, unknown> = {
      minutes: figure(played, `${name} minutes, ${words}`, 'minutes'),
    };
    for (const id of ids) {
      const total = totals.find((t) => t.half === half && t.metric_id === id)?.total ?? 0;
      const label = inSentence(metricById(id)!.label);
      figures[id] = figure((total / played) * 90, `${name} ${label} per 90, ${words}`, 'per 90', {
        sample,
      });
    }
    out[key] = figures;
  }
  return out;
}

/** The neighbours the Similar page lists, with their scores. */
async function readSimilar(
  p: PlayerRow,
  similar: Similar,
  entities: Entities,
  caveats: string[],
): Promise<unknown[] | null> {
  const result = await similar(
    p.player_id,
    similarQuerySchema.parse({ comp: p.comp_season, limit: SIMILAR_SHOWN }),
  );
  if (!result.available) {
    if (result.reason) caveats.push(result.reason);
    return null;
  }
  return result.results.map((r) => {
    const name = entities.player(r.player_id, shownName(r));
    return {
      name,
      team: entities.team(r.team_id, r.team_name),
      age: ageFigure(r.age_at_start, name),
      minutes: figure(r.minutes, `${name} minutes`, 'minutes'),
      similarity: figure(r.score, `${name} similarity to ${shownName(p)}`),
    };
  });
}
