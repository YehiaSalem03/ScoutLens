/**
 * Which block of the comparison a metric sits in. The API carries no category (the catalog is
 * about position groups and polarity), so the grouping is presentation and lives here, keyed by
 * catalog id. An id nobody listed falls into "other" rather than disappearing.
 */
export const CATEGORY_ORDER = [
  'shooting',
  'creation',
  'progression',
  'defending',
  'other',
] as const;
export type MetricCategory = (typeof CATEGORY_ORDER)[number];

const BY_ID: Record<string, MetricCategory> = {
  np_goals: 'shooting',
  np_shots: 'shooting',
  npxg: 'shooting',
  shot_placement: 'shooting',
  box_touches: 'shooting',
  xa: 'creation',
  key_passes: 'creation',
  assists: 'creation',
  dribbles_completed: 'creation',
  dribble_success_pct: 'creation',
  progressive_passes: 'progression',
  progressive_carries: 'progression',
  pass_completion_pct: 'progression',
  pass_completion_under_pressure_pct: 'progression',
  xt_added: 'progression',
  vaep: 'progression',
  vaep_pass: 'progression',
  vaep_carry: 'progression',
  vaep_dribble: 'creation',
  vaep_shot: 'shooting',
  vaep_defend: 'defending',
  speed_on_ball: 'progression',
  dispossessed: 'progression',
  miscontrols: 'progression',
  tackles_won: 'defending',
  tackle_win_pct: 'defending',
  interceptions: 'defending',
  blocks: 'defending',
  clearances: 'defending',
  ball_recoveries: 'defending',
  pressures: 'defending',
  fouls_committed: 'defending',
  fouls_won: 'defending',
  dribbled_past: 'defending',
  gk_actions: 'defending',
  gk_goals_prevented: 'defending',
  aerials_won: 'defending',
  aerials_lost: 'defending',
  aerial_win_pct: 'defending',
  tackles_won_padj: 'defending',
  interceptions_padj: 'defending',
  possession_share: 'defending',
  sca: 'creation',
  gca: 'creation',
  xg_chain: 'creation',
  xg_buildup: 'creation',
  counterpressures: 'defending',
  counterpress_pct: 'defending',
  crosses: 'creation',
  cross_accuracy_pct: 'creation',
  cut_backs: 'creation',
  switches: 'progression',
  passes_into_box: 'creation',
  passes_into_final_third: 'progression',
};

export function categoryOf(metricId: string): MetricCategory {
  return BY_ID[metricId] ?? 'other';
}
