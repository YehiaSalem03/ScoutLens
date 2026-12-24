/**
 * What the printed report shows for each position group, and the words it uses.
 *
 * Design position: the report is one page, so each group gets a chosen list, not every metric the
 * catalog ranks. Luck-heavy rates stay on the profile. A phrase is null where the figure must not be
 * read that way: crossing little is a style. Goals prevented can be named either way, always with a
 * note that one season is a small sample.
 */
import type { PositionGroupId } from '@scoutlens/shared';

export type ReportTheme =
  'scoring' | 'creating' | 'passing' | 'carrying' | 'defending' | 'air' | 'pressing' | 'saving';

export interface ReportPhrases {
  theme: ReportTheme;
  strength: string | null;
  weakness: string | null;
}

const phrases = (
  theme: ReportTheme,
  strength: string | null,
  weakness: string | null,
): ReportPhrases => ({ theme, strength, weakness });

export const REPORT_PHRASES: Readonly<Record<string, ReportPhrases>> = {
  npxg: phrases('scoring', 'gets good chances', 'gets few good chances'),
  np_shots: phrases('scoring', 'shoots often', 'rarely shoots'),
  box_touches: phrases(
    'scoring',
    'is often on the ball in the box',
    'is rarely on the ball in the box',
  ),
  xa: phrases('creating', 'creates good chances for others', 'creates few good chances for others'),
  sca: phrases('creating', 'has a hand in many shots', 'has a hand in few shots'),
  passes_into_box: phrases(
    'creating',
    'gets the ball into the box',
    'rarely gets the ball into the box',
  ),
  crosses: phrases('creating', 'crosses often', null),
  xg_buildup: phrases(
    'creating',
    'helps start dangerous moves',
    'is rarely part of dangerous moves',
  ),
  progressive_passes: phrases(
    'passing',
    'moves the team forward with passes',
    'plays few passes that move the team forward',
  ),
  passes_into_final_third: phrases(
    'passing',
    'finds the final third',
    'rarely finds the final third',
  ),
  pass_completion_pct: phrases('passing', 'keeps passes accurate', 'gives passes away'),
  pass_completion_under_pressure_pct: phrases(
    'passing',
    'passes well under pressure',
    'passes poorly under pressure',
  ),
  progressive_carries: phrases(
    'carrying',
    'carries the ball forward',
    'rarely carries the ball forward',
  ),
  dribbles_completed: phrases(
    'carrying',
    'beats opponents on the dribble',
    'rarely beats an opponent',
  ),
  dispossessed: phrases(
    'carrying',
    'is rarely tackled on the ball',
    'is often tackled on the ball',
  ),
  tackles_won_padj: phrases('defending', 'wins many tackles', 'wins few tackles'),
  interceptions_padj: phrases('defending', 'cuts out many passes', 'cuts out few passes'),
  ball_recoveries: phrases('defending', 'picks up many loose balls', 'picks up few loose balls'),
  dribbled_past: phrases('defending', 'is hard to dribble past', 'is often dribbled past'),
  fouls_committed: phrases('defending', 'rarely fouls', 'fouls often'),
  aerials_won: phrases('air', 'wins many headers', 'wins few headers'),
  aerial_win_pct: phrases('air', 'wins a high share of headers', 'loses a high share of headers'),
  pressures: phrases('pressing', 'presses a lot', 'presses little'),
  counterpressures: phrases(
    'pressing',
    'presses at once when the ball is lost',
    'rarely presses when the ball is lost',
  ),
  gk_goals_prevented: phrases(
    'saving',
    'prevents more goals than most goalkeepers',
    'prevents fewer goals than most goalkeepers',
  ),
};

/** The table rows of each group, in the order they are printed. */
export const REPORT_METRIC_IDS: Readonly<Record<PositionGroupId, readonly string[]>> = {
  GK: ['gk_goals_prevented', 'pass_completion_pct', 'progressive_passes'],
  CB: [
    'tackles_won_padj',
    'interceptions_padj',
    'dribbled_past',
    'fouls_committed',
    'aerials_won',
    'aerial_win_pct',
    'progressive_passes',
    'passes_into_final_third',
    'pass_completion_pct',
    'pass_completion_under_pressure_pct',
    'progressive_carries',
    'xg_buildup',
  ],
  FB: [
    'tackles_won_padj',
    'interceptions_padj',
    'dribbled_past',
    'aerial_win_pct',
    'xa',
    'sca',
    'crosses',
    'passes_into_box',
    'progressive_passes',
    'pass_completion_under_pressure_pct',
    'progressive_carries',
    'dribbles_completed',
    'pressures',
  ],
  DM_CM: [
    'tackles_won_padj',
    'interceptions_padj',
    'ball_recoveries',
    'dribbled_past',
    'aerial_win_pct',
    'progressive_passes',
    'passes_into_final_third',
    'pass_completion_under_pressure_pct',
    'sca',
    'xg_buildup',
    'progressive_carries',
    'dispossessed',
    'pressures',
    'counterpressures',
  ],
  AM_W: [
    'npxg',
    'box_touches',
    'xa',
    'sca',
    'passes_into_box',
    'crosses',
    'progressive_passes',
    'pass_completion_under_pressure_pct',
    'progressive_carries',
    'dribbles_completed',
    'dispossessed',
    'pressures',
    'counterpressures',
  ],
  ST: [
    'npxg',
    'np_shots',
    'box_touches',
    'xa',
    'sca',
    'xg_buildup',
    'progressive_carries',
    'dribbles_completed',
    'dispossessed',
    'aerials_won',
    'aerial_win_pct',
    'pressures',
    'counterpressures',
  ],
};
