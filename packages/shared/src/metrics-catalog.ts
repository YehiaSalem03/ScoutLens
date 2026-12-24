/**
 * The player-metric catalog: which metrics exist, which way is "good", and which
 * position groups each applies to (docs/METRICS.md is the prose spec).
 *
 * Design position: the pipeline computes from this list and the API/web read it, so a
 * metric cannot be added to one side only. Polarity carries a provenance string, like a
 * tunable: "fouls are bad" is a judgement, and an unexplained one is how highlights end
 * up praising a player for losing the ball. This file is import-free on purpose: the
 * pipeline loads it with plain Node, which cannot resolve extensionless TS imports.
 */

export const POSITION_GROUPS = ['GK', 'CB', 'FB', 'DM_CM', 'AM_W', 'ST'] as const;
export type PositionGroupId = (typeof POSITION_GROUPS)[number];

/** `neutral` metrics are shown but never highlighted or used for weak-position scoring. */
export type MetricPolarity = 'higher_better' | 'lower_better' | 'neutral';

export interface MetricDef {
  id: string;
  label: string;
  /** `per90`: total x 90 / minutes. `rate`: a percentage of attempts, stored in `total`. */
  kind: 'per90' | 'rate';
  unit: string;
  polarity: MetricPolarity;
  /** Why this direction is "good" (never empty). */
  polarityProvenance: string;
  /** Position groups the metric is ranked and vectorised for. */
  groups: readonly PositionGroupId[];
  /** Position groups for which it is a key metric (weak positions, key-metrics table). */
  keyFor: readonly PositionGroupId[];
  /** Needs the xG model, the xT grid or the VAEP models to have been applied; NULL when it has not. */
  needs: 'xg' | 'xt' | 'vaep' | null;
  /** Rate metrics: ids of the two count metrics the percentage divides. */
  rate?: { numerator: string; denominator: string };
  /** Split by game state (winning, drawing, losing) in `player_season_state_metric`. Per-90 count metrics only. */
  gameState: boolean;
  /** False for metrics that are ranked and shown but kept out of the z-vector (similarity and roles). */
  inVector: boolean;
  /**
   * The profile panel that shows this metric, for metrics added after the core set. A panel metric is
   * ranked and shown in its own card but kept out of the highlights, the radar, the comparison and the
   * z-vector, so adding one never moves a figure, a highlight or a similarity score that was there before.
   */
  panel: MetricPanel | null;
}

/** Profile panels for the metrics added after the core set (see MetricDef.panel). */
export const METRIC_PANELS = [
  'aerials',
  'possession_adjusted',
  'chance_creation',
  'pressing',
  'crossing',
] as const;
export type MetricPanel = (typeof METRIC_PANELS)[number];

const OUTFIELD = ['CB', 'FB', 'DM_CM', 'AM_W', 'ST'] as const;

const MORE = 'More is better: a volume of useful actions (design choice, 2c).';
const FEWER =
  'Fewer is better: the action costs the team possession or a set piece (design choice, 2c).';

function def(
  id: string,
  label: string,
  kind: MetricDef['kind'],
  polarity: MetricPolarity,
  polarityProvenance: string,
  groups: readonly PositionGroupId[],
  keyFor: readonly PositionGroupId[] = [],
  extra: {
    needs?: 'xg' | 'xt' | 'vaep';
    rate?: MetricDef['rate'];
    gameState?: true;
    noVector?: true;
    panel?: MetricPanel;
  } = {},
): MetricDef {
  return {
    id,
    label,
    kind,
    unit: kind === 'rate' ? '%' : 'per 90',
    polarity,
    polarityProvenance,
    groups,
    keyFor,
    needs: extra.needs ?? null,
    gameState: extra.gameState ?? false,
    inVector: !extra.noVector && !extra.panel,
    panel: extra.panel ?? null,
    ...(extra.rate ? { rate: extra.rate } : {}),
  };
}

/** Order matters: it is the vector dimension order (vectorMetricIds) and the display order. */
export const METRICS_CATALOG: readonly MetricDef[] = [
  def(
    'np_goals',
    'Non-penalty goals',
    'per90',
    'higher_better',
    'Goals are the outcome of attacking play; penalties are removed so a taker is not rewarded for the award.',
    ['AM_W', 'ST'],
    ['ST'],
  ),
  def(
    'np_shots',
    'Non-penalty shots',
    'per90',
    'higher_better',
    MORE,
    ['DM_CM', 'AM_W', 'ST'],
    ['ST'],
    { gameState: true },
  ),
  def(
    'npxg',
    'Non-penalty xG',
    'per90',
    'higher_better',
    'Chance quality created for the shooter, independent of finishing luck.',
    ['DM_CM', 'AM_W', 'ST'],
    ['AM_W', 'ST'],
    { needs: 'xg', gameState: true },
  ),
  def(
    'shot_placement',
    'Shot placement (xGOT minus xG)',
    'per90',
    'higher_better',
    'Post-shot xG minus pre-shot xG on the on-target shots: positive means the shooter put the ball where it was harder to save than the chance alone suggested. Less noisy than goals minus xG because it does not wait for the ball to go in. Not in the similarity vector, so a new model does not move who looks alike.',
    ['DM_CM', 'AM_W', 'ST'],
    [],
    { needs: 'xg', noVector: true },
  ),
  def(
    'xa',
    'Expected assists (xA)',
    'per90',
    'higher_better',
    "xG of the shots a player's passes created.",
    ['FB', 'DM_CM', 'AM_W', 'ST'],
    ['FB', 'AM_W', 'ST'],
    { needs: 'xg' },
  ),
  def(
    'key_passes',
    'Key passes',
    'per90',
    'higher_better',
    MORE,
    ['FB', 'DM_CM', 'AM_W', 'ST'],
    ['AM_W'],
  ),
  def('assists', 'Assists', 'per90', 'higher_better', 'Passes that led directly to a goal.', [
    'FB',
    'DM_CM',
    'AM_W',
    'ST',
  ]),
  def(
    'box_touches',
    'Touches in the box',
    'per90',
    'higher_better',
    'On-ball actions inside the penalty area are the strongest proxy for presence in dangerous zones.',
    ['AM_W', 'ST'],
    ['ST'],
  ),
  def(
    'dribbles_completed',
    'Dribbles completed',
    'per90',
    'higher_better',
    MORE,
    ['FB', 'DM_CM', 'AM_W', 'ST'],
    ['AM_W'],
  ),
  def(
    'dribble_success_pct',
    'Dribble success',
    'rate',
    'higher_better',
    'Share of take-ons that beat the opponent.',
    ['FB', 'AM_W', 'ST'],
    [],
    { rate: { numerator: 'dribbles_completed', denominator: 'dribbles_attempted' } },
  ),
  def(
    'progressive_passes',
    'Progressive passes',
    'per90',
    'higher_better',
    'Wyscout definition: completed passes that move the ball decisively toward goal.',
    ['GK', 'CB', 'FB', 'DM_CM', 'AM_W'],
    ['GK', 'CB', 'FB', 'DM_CM'],
    { gameState: true },
  ),
  def(
    'progressive_carries',
    'Progressive carries',
    'per90',
    'higher_better',
    'Wyscout definition applied to carries.',
    [...OUTFIELD],
    ['FB', 'AM_W'],
    { gameState: true },
  ),
  def(
    'pass_completion_pct',
    'Pass completion',
    'rate',
    'higher_better',
    'Share of attempted passes that reach a teammate.',
    ['GK', ...OUTFIELD],
    ['GK', 'CB', 'DM_CM'],
    { rate: { numerator: 'passes_completed', denominator: 'passes_attempted' } },
  ),
  def(
    'pass_completion_under_pressure_pct',
    'Pass completion under pressure',
    'rate',
    'higher_better',
    'Share of passes made while an opponent was closing the player down that reach a teammate; keeping the ball under pressure is the skill.',
    ['CB', 'FB', 'DM_CM', 'AM_W'],
    [],
    {
      rate: {
        numerator: 'passes_completed_under_pressure',
        denominator: 'passes_attempted_under_pressure',
      },
    },
  ),
  def(
    'xt_added',
    'xT added',
    'per90',
    'higher_better',
    'Sum of the threat added by completed passes and carries.',
    [...OUTFIELD],
    ['DM_CM'],
    { needs: 'xt' },
  ),
  def(
    'vaep',
    'VAEP',
    'per90',
    'higher_better',
    "Sum of the possession value of every action: how much it raised its team's chance of scoring and lowered the chance of conceding within the next ten actions (data/ml/reports/vaep/model_card.md).",
    [...OUTFIELD],
    [],
    { needs: 'vaep', noVector: true },
  ),
  def(
    'vaep_pass',
    'VAEP from passes',
    'per90',
    'higher_better',
    'The part of VAEP earned by passes, set-piece deliveries and crosses.',
    [...OUTFIELD],
    [],
    { needs: 'vaep', noVector: true },
  ),
  def(
    'vaep_carry',
    'VAEP from carries',
    'per90',
    'higher_better',
    'The part of VAEP earned by carrying the ball.',
    [...OUTFIELD],
    [],
    { needs: 'vaep', noVector: true },
  ),
  def(
    'vaep_dribble',
    'VAEP from take-ons',
    'per90',
    'higher_better',
    'The part of VAEP earned by take-ons; a failed one costs the team its chance, so it can be negative.',
    [...OUTFIELD],
    [],
    { needs: 'vaep', noVector: true },
  ),
  def(
    'vaep_shot',
    'VAEP from shots',
    'per90',
    'higher_better',
    'The part of VAEP earned by shots; a goal is worth the chance it ended, a wasted shot costs the possession.',
    [...OUTFIELD],
    [],
    { needs: 'vaep', noVector: true },
  ),
  def(
    'vaep_defend',
    'VAEP from defending',
    'per90',
    'higher_better',
    'The part of VAEP earned by tackles, interceptions, clearances, blocks, recoveries and lost aerial duels.',
    [...OUTFIELD],
    [],
    { needs: 'vaep', noVector: true },
  ),
  def(
    'tackles_won',
    'Tackles won',
    'per90',
    'higher_better',
    MORE,
    ['CB', 'FB', 'DM_CM', 'AM_W'],
    ['FB', 'DM_CM'],
  ),
  def(
    'tackle_win_pct',
    'Tackle success',
    'rate',
    'higher_better',
    'Share of tackles that win the ball or the duel.',
    ['CB', 'FB', 'DM_CM'],
    ['CB'],
    { rate: { numerator: 'tackles_won', denominator: 'tackles' } },
  ),
  def(
    'interceptions',
    'Interceptions',
    'per90',
    'higher_better',
    MORE,
    ['CB', 'FB', 'DM_CM'],
    ['CB', 'FB', 'DM_CM'],
    { gameState: true },
  ),
  def('blocks', 'Blocks', 'per90', 'higher_better', MORE, ['CB', 'FB', 'DM_CM']),
  def(
    'clearances',
    'Clearances',
    'per90',
    'neutral',
    'Volume mixes good defending with a team under pressure, so no direction is asserted.',
    ['CB', 'FB'],
  ),
  def('ball_recoveries', 'Ball recoveries', 'per90', 'higher_better', MORE, [
    'CB',
    'FB',
    'DM_CM',
    'AM_W',
  ]),
  def(
    'pressures',
    'Pressures',
    'per90',
    'higher_better',
    'Pressing intensity; whether it is wanted is a style call, so it is not a key metric.',
    ['FB', 'DM_CM', 'AM_W', 'ST'],
    [],
    { gameState: true },
  ),
  def('fouls_committed', 'Fouls committed', 'per90', 'lower_better', FEWER, ['CB', 'FB', 'DM_CM']),
  def('fouls_won', 'Fouls won', 'per90', 'higher_better', 'Fouls drawn win the team a restart.', [
    'FB',
    'DM_CM',
    'AM_W',
    'ST',
  ]),
  def('dispossessed', 'Dispossessed', 'per90', 'lower_better', FEWER, [
    'FB',
    'DM_CM',
    'AM_W',
    'ST',
  ]),
  def('miscontrols', 'Miscontrols', 'per90', 'lower_better', FEWER, ['FB', 'DM_CM', 'AM_W', 'ST']),
  def(
    'dribbled_past',
    'Dribbled past',
    'per90',
    'lower_better',
    'Being beaten one-v-one is a defensive failure.',
    ['CB', 'FB', 'DM_CM', 'AM_W'],
  ),
  def(
    'gk_goals_prevented',
    'Goals prevented',
    'per90',
    'higher_better',
    "Post-shot xG of the on-target shots faced minus the goals conceded: positive means the keeper stopped more than the shots' placement and context would predict. The data cannot separate the keeper from the defence in front of him. Not in the similarity vector.",
    ['GK'],
    ['GK'],
    { needs: 'xg', noVector: true },
  ),
  def(
    'gk_actions',
    'Goalkeeper actions',
    'per90',
    'neutral',
    'Saves, claims, punches and the other goalkeeper events counted together, so volume alone says nothing about quality.',
    ['GK'],
  ),
  // Panel metrics: appended after the core set, so no existing order (vector, display) moves.
  def(
    'aerials_won',
    'Aerial duels won',
    'per90',
    'higher_better',
    "Headers won against an opponent. StatsBomb records the winner's action (a pass, clearance, shot or miscontrol) with aerial_won and the loser's as an Aerial Lost duel.",
    [...OUTFIELD],
    [],
    { panel: 'aerials' },
  ),
  def(
    'aerials_lost',
    'Aerial duels lost',
    'per90',
    'neutral',
    'Volume mixes how often a player goes up for the ball with how often they lose, so no direction is asserted; the win rate is the judgement.',
    [...OUTFIELD],
    [],
    { panel: 'aerials' },
  ),
  def(
    'aerial_win_pct',
    'Aerial win rate',
    'rate',
    'higher_better',
    'Share of contested headers won: the centre-back and target-striker stat in every scouting template.',
    [...OUTFIELD],
    [],
    { panel: 'aerials', rate: { numerator: 'aerials_won', denominator: 'aerial_duels' } },
  ),
  def(
    'tackles_won_padj',
    'Tackles won, possession-adjusted',
    'per90',
    'higher_better',
    "Tackles won scaled by the sigmoid 2 / (1 + e^(-0.1 x (possession - 50))) of the team's share of passes while the player was on the pitch (StatsBomb's possession adjustment): a defender whose team keeps the ball has fewer chances to tackle, so the count is scaled up, and down for a team that rarely has it.",
    ['CB', 'FB', 'DM_CM', 'AM_W'],
    [],
    { panel: 'possession_adjusted' },
  ),
  def(
    'interceptions_padj',
    'Interceptions, possession-adjusted',
    'per90',
    'higher_better',
    'Interceptions scaled by the same possession sigmoid as possession-adjusted tackles.',
    ['CB', 'FB', 'DM_CM'],
    [],
    { panel: 'possession_adjusted' },
  ),
  def(
    'possession_share',
    "Team's share of passes while on the pitch",
    'rate',
    'neutral',
    'Context for the adjustment, not a skill: each match is weighted by the minutes the player played in it.',
    ['CB', 'FB', 'DM_CM', 'AM_W'],
    [],
    {
      panel: 'possession_adjusted',
      rate: { numerator: 'possession_share_minutes', denominator: 'possession_minutes' },
    },
  ),
  def(
    'sca',
    'Shot-creating actions',
    'per90',
    'higher_better',
    "FBref's definition: the two attacking actions directly before a shot in the same possession (completed passes, completed take-ons, fouls won, an earlier shot, tackles or interceptions won). Credits the moves behind a chance, not only the last pass.",
    [...OUTFIELD],
    [],
    { panel: 'chance_creation' },
  ),
  def(
    'gca',
    'Goal-creating actions',
    'per90',
    'higher_better',
    'Shot-creating actions whose shot was a goal.',
    [...OUTFIELD],
    [],
    { panel: 'chance_creation' },
  ),
  def(
    'xg_chain',
    'xG chain',
    'per90',
    'higher_better',
    'The non-penalty xG of every possession ending in a shot that the player took part in, credited in full to each player in it: rewards being part of dangerous moves wherever they start.',
    [...OUTFIELD],
    [],
    { needs: 'xg', panel: 'chance_creation' },
  ),
  def(
    'xg_buildup',
    'xG buildup',
    'per90',
    'higher_better',
    'xG chain without the possessions where the player only carried, took the shot or made the key pass: credits the deep players whose passes start moves that xA never sees.',
    [...OUTFIELD],
    [],
    { needs: 'xg', panel: 'chance_creation' },
  ),
  def(
    'counterpressures',
    'Counterpressures',
    'per90',
    'higher_better',
    "StatsBomb's counterpress flag: a pressure within 5 seconds of the team losing the ball, the press that tries to win it straight back.",
    ['FB', 'DM_CM', 'AM_W', 'ST'],
    [],
    { panel: 'pressing' },
  ),
  def(
    'counterpress_pct',
    'Share of pressures that are counterpresses',
    'rate',
    'neutral',
    "Style, not skill: how much of a player's pressing comes straight after the ball is lost.",
    ['FB', 'DM_CM', 'AM_W', 'ST'],
    [],
    { panel: 'pressing', rate: { numerator: 'counterpressures', denominator: 'pressures' } },
  ),
  def(
    'crosses',
    'Crosses',
    'per90',
    'higher_better',
    'Open-play passes StatsBomb marks as a cross, completed or not; corners, free kicks and throw-ins are left out. More means the player delivers more often: it is volume, not quality, so read it with the accuracy beside it.',
    ['FB', 'AM_W'],
    [],
    { panel: 'crossing' },
  ),
  def(
    'cross_accuracy_pct',
    'Cross accuracy',
    'rate',
    'higher_better',
    'Share of open-play crosses that reach a teammate.',
    ['FB', 'AM_W'],
    [],
    { panel: 'crossing', rate: { numerator: 'crosses_completed', denominator: 'crosses' } },
  ),
  def(
    'cut_backs',
    'Cut-backs',
    'per90',
    'higher_better',
    "StatsBomb's cut-back flag: a low ball played backwards inside the penalty area, one of the best chances a pass can make. Open play only, and every attempt is counted because they are rare.",
    ['FB', 'AM_W', 'ST'],
    [],
    { panel: 'crossing' },
  ),
  def(
    'switches',
    'Switches of play',
    'per90',
    'higher_better',
    'Completed open-play passes that travel over 40 yards across the pitch, moving play away from the crowded side. A cross to the far post is not counted as a switch.',
    ['CB', 'FB', 'DM_CM', 'AM_W'],
    [],
    { panel: 'crossing' },
  ),
  def(
    'passes_into_box',
    'Passes into the penalty area',
    'per90',
    'higher_better',
    'Completed open-play passes that start outside the penalty area and end inside it, crosses included: more means the player gets the ball to dangerous places more often.',
    ['FB', 'DM_CM', 'AM_W', 'ST'],
    [],
    { panel: 'crossing' },
  ),
  def(
    'passes_into_final_third',
    'Passes into the final third',
    'per90',
    'higher_better',
    'Completed open-play passes that start short of the last 40 yards of the pitch and end inside them: more means the player moves the team into attacking ground more often.',
    ['CB', 'FB', 'DM_CM', 'AM_W'],
    [],
    { panel: 'crossing' },
  ),
];

/** Count metrics a rate divides but that are not published themselves. */
export const SUPPORT_COUNT_IDS = [
  'tackles',
  'dribbles_attempted',
  'passes_attempted',
  'passes_completed',
  'passes_attempted_under_pressure',
  'passes_completed_under_pressure',
  'aerial_duels',
  'possession_share_minutes',
  'possession_minutes',
  'crosses_completed',
] as const;

export function metricById(id: string): MetricDef | undefined {
  return METRICS_CATALOG.find((m) => m.id === id);
}

/** The metrics a profile panel shows, in catalog order. */
export function panelMetricIds(panel: MetricPanel): string[] {
  return METRICS_CATALOG.filter((m) => m.panel === panel).map((m) => m.id);
}

/** Key metrics for a position group, in catalog order. */
export function keyMetricIds(group: PositionGroupId): string[] {
  return METRICS_CATALOG.filter((m) => m.keyFor.includes(group)).map((m) => m.id);
}

export interface ModelAvailability {
  xg: boolean;
  xt: boolean;
  vaep?: boolean;
}

/**
 * The z-vector dimensions for a group, in order: per-90 metrics ranked for the group whose
 * model dependency is available. player_vector.z has no column names, so this is the key to it.
 */
export function vectorMetricIds(group: PositionGroupId, available: ModelAvailability): string[] {
  return METRICS_CATALOG.filter(
    (m) =>
      m.kind === 'per90' &&
      m.inVector &&
      m.groups.includes(group) &&
      (m.needs === null || available[m.needs]),
  ).map((m) => m.id);
}
