/**
 * Archetype presets: a named recipe of weighted metrics for the scored player search.
 *
 * Design position: a preset is ScoutLens's own opinion, not StatsBomb data, so each one carries a
 * plain description, a reason for every weight and a provenance line. Selecting one only fills in
 * the search (position, weights, floors, minutes); the scout can then edit every part, so a preset
 * is a starting point, never a verdict. Metric ids are checked against the catalog in the tests.
 */
import type { PositionGroupId } from './metrics-catalog';

export interface ArchetypeWeight {
  metric_id: string;
  /** 1 (nice to have) to 3 (defines the profile). */
  weight: 1 | 2 | 3;
  /** One line on why this metric belongs to the profile. */
  reason: string;
}

export interface ArchetypeThreshold {
  metric_id: string;
  /** A percentile floor, 0 to 99: players below it are left out. */
  min: number;
}

export interface Archetype {
  id: string;
  label: string;
  position: PositionGroupId;
  /** A plain one-line description of the player. */
  description: string;
  weights: readonly ArchetypeWeight[];
  thresholds: readonly ArchetypeThreshold[];
  /** Minutes a player needs in the season to be listed. */
  minMinutes: number;
  provenance: string;
}

const PROVENANCE = 'ScoutLens definition';
const MINUTES = 900;

export const ARCHETYPES: readonly Archetype[] = [
  {
    id: 'ball-playing-centre-back',
    label: 'Ball-playing centre-back',
    position: 'CB',
    description: 'A centre-back who moves the ball forward and keeps it under pressure.',
    weights: [
      {
        metric_id: 'progressive_passes',
        weight: 3,
        reason: 'Passes that move the ball decisively toward goal are the job.',
      },
      {
        metric_id: 'pass_completion_under_pressure_pct',
        weight: 2,
        reason: 'He must keep the ball when an opponent closes him down.',
      },
      {
        metric_id: 'pass_completion_pct',
        weight: 2,
        reason: 'Safe, accurate passing is the base of building from the back.',
      },
      {
        metric_id: 'interceptions',
        weight: 1,
        reason: 'He still has to defend: reading passes wins the ball without a tackle.',
      },
    ],
    thresholds: [{ metric_id: 'pass_completion_pct', min: 40 }],
    minMinutes: MINUTES,
    provenance: PROVENANCE,
  },
  {
    id: 'creative-full-back',
    label: 'Creative full-back',
    position: 'FB',
    description: 'A full-back who creates chances from wide areas.',
    weights: [
      {
        metric_id: 'xa',
        weight: 3,
        reason: 'The chance quality his passes create is the clearest sign of creativity.',
      },
      {
        metric_id: 'key_passes',
        weight: 2,
        reason: 'Passes that lead to a shot show how often he sets teammates up.',
      },
      {
        metric_id: 'progressive_carries',
        weight: 2,
        reason: 'Driving the ball up the flank moves the team forward.',
      },
      {
        metric_id: 'progressive_passes',
        weight: 1,
        reason: 'Forward passing adds to the carrying.',
      },
      {
        metric_id: 'dribbles_completed',
        weight: 1,
        reason: 'Beating a player one-v-one opens the wide areas.',
      },
    ],
    thresholds: [{ metric_id: 'progressive_carries', min: 40 }],
    minMinutes: MINUTES,
    provenance: PROVENANCE,
  },
  {
    id: 'press-resistant-midfielder',
    label: 'Press-resistant midfielder',
    position: 'DM_CM',
    description: 'A midfielder who keeps the ball when opponents press him.',
    weights: [
      {
        metric_id: 'pass_completion_under_pressure_pct',
        weight: 3,
        reason: 'The direct measure: passes completed while an opponent is closing him down.',
      },
      {
        metric_id: 'dispossessed',
        weight: 2,
        reason: 'Fewer times losing the ball to a tackle (a lower figure scores higher).',
      },
      {
        metric_id: 'miscontrols',
        weight: 1,
        reason: 'Fewer heavy touches under pressure (a lower figure scores higher).',
      },
      {
        metric_id: 'progressive_passes',
        weight: 2,
        reason: 'He should use the ball well once it is safe, not only keep it.',
      },
    ],
    thresholds: [{ metric_id: 'pass_completion_under_pressure_pct', min: 40 }],
    minMinutes: MINUTES,
    provenance: PROVENANCE,
  },
  {
    id: 'ball-winning-midfielder',
    label: 'Ball-winning midfielder',
    position: 'DM_CM',
    description: 'A midfielder who wins the ball back and breaks up play.',
    weights: [
      { metric_id: 'tackles_won', weight: 3, reason: 'Winning the duel is the core action.' },
      {
        metric_id: 'interceptions',
        weight: 2,
        reason: 'Cutting out passes wins the ball without a challenge.',
      },
      {
        metric_id: 'ball_recoveries',
        weight: 2,
        reason: 'Picking up loose balls restarts the attack quickly.',
      },
      {
        metric_id: 'tackle_win_pct',
        weight: 1,
        reason: 'A high success rate separates a ball-winner from a reckless tackler.',
      },
      {
        metric_id: 'fouls_committed',
        weight: 1,
        reason:
          'Winning the ball cleanly gives away fewer free kicks (a lower figure scores higher).',
      },
    ],
    thresholds: [{ metric_id: 'tackles_won', min: 40 }],
    minMinutes: MINUTES,
    provenance: PROVENANCE,
  },
  {
    id: 'ball-carrying-winger',
    label: 'Ball-carrying winger',
    position: 'AM_W',
    description: 'A winger who drives at defenders and takes the team up the pitch.',
    weights: [
      {
        metric_id: 'progressive_carries',
        weight: 3,
        reason: 'Carrying the ball toward goal is the defining action.',
      },
      {
        metric_id: 'dribbles_completed',
        weight: 3,
        reason: 'Beating a defender is how a winger creates the space to carry.',
      },
      {
        metric_id: 'dribble_success_pct',
        weight: 2,
        reason: 'Successful take-ons, not only attempts, keep the ball.',
      },
      {
        metric_id: 'box_touches',
        weight: 1,
        reason: 'Carries that end in the box are the useful ones.',
      },
    ],
    thresholds: [{ metric_id: 'progressive_carries', min: 60 }],
    minMinutes: MINUTES,
    provenance: PROVENANCE,
  },
  {
    id: 'poacher',
    label: 'Poacher',
    position: 'ST',
    description: 'A striker who scores from chances inside the box.',
    weights: [
      { metric_id: 'np_goals', weight: 3, reason: 'Goals, without penalties, are the output.' },
      {
        metric_id: 'npxg',
        weight: 3,
        reason: 'The quality of chances he gets shows if the goals will keep coming.',
      },
      {
        metric_id: 'box_touches',
        weight: 2,
        reason: 'A poacher lives in the penalty area.',
      },
      { metric_id: 'np_shots', weight: 1, reason: 'Volume of shots adds to the chances.' },
    ],
    thresholds: [{ metric_id: 'box_touches', min: 50 }],
    minMinutes: MINUTES,
    provenance: PROVENANCE,
  },
  {
    id: 'pressing-forward',
    label: 'Pressing forward',
    position: 'ST',
    description: 'A striker who presses from the front and still gets chances.',
    weights: [
      {
        metric_id: 'pressures',
        weight: 3,
        reason: 'Closing down defenders and goalkeepers is the defining work.',
      },
      {
        metric_id: 'npxg',
        weight: 2,
        reason: 'He must still reach good chances, not only run.',
      },
      {
        metric_id: 'np_goals',
        weight: 1,
        reason: 'Goals show the chances were taken.',
      },
      {
        metric_id: 'fouls_won',
        weight: 1,
        reason: 'Pressing and holding the ball up win free kicks.',
      },
      {
        metric_id: 'dispossessed',
        weight: 1,
        reason: 'Fewer times losing the ball when pressed back (a lower figure scores higher).',
      },
    ],
    thresholds: [{ metric_id: 'pressures', min: 60 }],
    minMinutes: MINUTES,
    provenance: PROVENANCE,
  },
];

export function archetypeById(id: string): Archetype | undefined {
  return ARCHETYPES.find((a) => a.id === id);
}
