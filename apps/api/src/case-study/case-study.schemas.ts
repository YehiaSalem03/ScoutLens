import { POSITION_GROUPS } from '@scoutlens/shared';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

// The ids of data/ml/ml/casestudy/rules.py, in the order results are listed in.
export const CASE_STUDY_RULES = [
  'scoutlens',
  'goals_assists',
  'most_minutes',
  'random',
  'first_half_vaep',
  // Added after the results were known; no part of the verdict.
  'combined',
] as const;
// The last view was added after the results were known, too.
export const CASE_STUDY_VIEWS = ['vaep', 'vaep_no_shots', 'vaep_danger_stopped'] as const;
export const CASE_STUDY_CHECKS = [
  'main',
  'eligible_900',
  'top_3',
  'hit_line_75',
  'hit_line_50',
  'without_barely_played',
] as const;
export const CASE_STUDY_PLAYERS = ['kante', 'mahrez', 'vardy'] as const;

const group = z.enum(POSITION_GROUPS);
const rule = z.enum(CASE_STUDY_RULES);
const int = z.number().int();
const maybe = z.number().nullable();

const metricPair = z.object({
  metric_id: z.string(),
  label: z.string(),
  z_target: z.number(),
  z_other: z.number(),
});

const similarPlayerSchema = z.object({
  player_id: int,
  player_name: z.string(),
  team_id: int,
  team_name: z.string().nullable(),
  minutes: z.number(),
  score: z.number().describe('Cosine similarity at the freeze date.'),
  shared_strengths: z.array(metricPair),
  biggest_difference: metricPair.extend({ higher: z.enum(['target', 'other']) }).nullable(),
});

const playerSchema = z.object({
  key: z.enum(CASE_STUDY_PLAYERS),
  player_id: int,
  player_name: z.string(),
  position_group: group.nullable(),
  team_id: int,
  team_name: z.string().nullable(),
  minutes_before: z.number(),
  rank: int.nullable().describe('Place among peers by the ScoutLens score at the freeze date.'),
  pool_size: int,
  score: maybe,
  key_metrics: z.array(
    z.object({ metric_id: z.string(), label: z.string(), value: maybe, percentile: maybe }),
  ),
  found: z.boolean(),
  in_top_3: z.boolean(),
  also_picked_by: z.array(rule),
  similar_method: z.enum(['noise_whitened_cosine', 'weighted_cosine']).nullable(),
  similar: z.array(similarPlayerSchema),
  after: z.object({
    minutes: z.number(),
    vaep90: maybe,
    percentile: maybe,
    hit: z.boolean(),
    vaep_danger90: maybe.describe('VAEP per 90 with danger stopped, added later.'),
    percentile_danger: maybe,
    hit_danger: z.boolean().nullable(),
    barely_played: z.boolean(),
    goals: int,
    assists: int,
    key_metrics: z.array(z.object({ metric_id: z.string(), label: z.string(), value: maybe })),
  }),
  label: z.enum(['found_held_up', 'found_not_held_up', 'missed', 'not_found_not_contradicted']),
});

const pickSchema = z.object({
  rule,
  position_group: group,
  rank: int,
  player_id: int,
  player_name: z.string(),
  team_id: int,
  team_name: z.string().nullable(),
  score: maybe.describe('The value the rule ranks on.'),
  minutes_before: z.number(),
  minutes_after: z.number(),
  barely_played: z.boolean(),
  counted: z.boolean().describe('False for goalkeepers, whose outcome is null.'),
  vaep90: maybe,
  percentile: maybe,
  hit: z.boolean().nullable(),
  vaep_no_shots90: maybe,
  percentile_no_shots: maybe,
  hit_no_shots: z.boolean().nullable(),
  vaep_danger90: maybe,
  percentile_danger: maybe,
  hit_danger: z.boolean().nullable(),
  gk_goals_prevented90: maybe,
});

const rateSchema = z.object({
  check: z
    .enum(CASE_STUDY_CHECKS)
    .describe(
      'Only `main` with view `vaep` decides the verdict. The view `vaep_danger_stopped` and the rule `combined` were added later.',
    ),
  view: z.enum(CASE_STUDY_VIEWS),
  rule,
  picks: int,
  hits: z.number().describe('For random, the expected number.'),
  rate: maybe,
  lo: maybe,
  hi: maybe,
  random_p: maybe.describe('Chance that random picks do at least as well.'),
  minus_goals_assists: maybe,
  minus_goals_assists_lo: maybe,
  minus_goals_assists_hi: maybe,
  minus_most_minutes: maybe,
  minus_most_minutes_lo: maybe,
  minus_most_minutes_hi: maybe,
});

const correlation = z.object({ n: int, r: maybe, lo: maybe, hi: maybe });

export const caseStudySchema = z.object({
  case_study_id: z.string(),
  freeze_date: z.string(),
  comp_season: z.string(),
  picks_per_group: int,
  min_minutes_before: int,
  min_minutes_after: int,
  hit_percentile: int,
  matches: z
    .object({
      before: int,
      after: int,
      first_date: z.string().nullable(),
      last_date: z.string().nullable(),
    })
    .describe('Matches of the season, split at the freeze date; that day counts as after.'),
  groups: z.array(
    z.object({
      position_group: group,
      eligible: int,
      peers: int,
      hits_among_peers: int.nullable(),
    }),
  ),
  verdict: z.object({
    passes: z.boolean(),
    beats_random: z.boolean(),
    beats_goals_assists: z.boolean(),
    beats_most_minutes: z.boolean(),
    random_p: z.number(),
    hits_needed: int,
    found: z.array(int),
    missed: z.array(int),
    headline: z.enum(['yes', 'partly', 'not_these_three', 'no']),
    ahead_not_proven: z.array(rule),
  }),
  whole_ranking: correlation.extend({ no_shots: correlation }),
  rates: z.array(rateSchema),
  picks: z.array(pickSchema),
  players: z.array(playerSchema),
  scored_against: z.object({
    pipeline_version: z.string(),
    source_manifest_sha: z.string(),
    vaep_id: z.string(),
    frozen_commit: z.string(),
    frozen_data_version: z.string(),
  }),
});
export type CaseStudy = z.infer<typeof caseStudySchema>;

export const caseStudyResultSchema = z.object({
  available: z.boolean(),
  reason: z.string().nullable().describe('Why there are no results, when there are none.'),
  study: caseStudySchema.nullable(),
});
export type CaseStudyResult = z.infer<typeof caseStudyResultSchema>;
export class CaseStudyResultDto extends createZodDto(caseStudyResultSchema) {}
