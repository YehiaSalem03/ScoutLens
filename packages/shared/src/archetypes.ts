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
    id: 'aerial-stopper',
    label: 'Aerial stopper',
    position: 'CB',
    description: 'A centre-back who wins the ball in the air and gets in the way of shots.',
    weights: [
      {
        metric_id: 'aerial_win_pct',
        weight: 3,
        reason: 'Winning most aerial duels is what defines the type.',
      },
      {
        metric_id: 'aerials_won',
        weight: 2,
        reason: 'The number won shows how much of the aerial work falls to the player.',
      },
      {
        metric_id: 'blocks',
        weight: 2,
        reason: 'Getting in the way of shots and passes protects the box.',
      },
      {
        metric_id: 'tackle_win_pct',
        weight: 1,
        reason: 'Duels on the ground still have to be won.',
      },
      {
        metric_id: 'dribbled_past',
        weight: 1,
        reason: 'A stopper is rarely beaten one-v-one (a lower figure scores higher).',
      },
    ],
    thresholds: [],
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
    id: 'defend-first-full-back',
    label: 'Defend-first full-back',
    position: 'FB',
    description: 'A full-back who defends the flank before joining the attack.',
    weights: [
      {
        metric_id: 'tackles_won',
        weight: 3,
        reason: 'Winning the duel against the winger is the core job.',
      },
      {
        metric_id: 'interceptions',
        weight: 2,
        reason: 'Reading the pass stops attacks before the duel.',
      },
      {
        metric_id: 'tackle_win_pct',
        weight: 2,
        reason: 'A high success rate means the flank is rarely left open by a lost tackle.',
      },
      {
        metric_id: 'dribbled_past',
        weight: 1,
        reason: 'Being beaten one-v-one is what opens the flank (a lower figure scores higher).',
      },
      {
        metric_id: 'blocks',
        weight: 1,
        reason: 'Blocking crosses and shots is part of holding the flank.',
      },
    ],
    thresholds: [],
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
    id: 'deep-playmaker',
    label: 'Deep playmaker',
    position: 'DM_CM',
    description: 'A midfielder who starts attacks from deep with forward passing.',
    weights: [
      {
        metric_id: 'progressive_passes',
        weight: 3,
        reason: 'Moving the ball decisively forward is the defining action.',
      },
      {
        metric_id: 'passes_into_final_third',
        weight: 2,
        reason: 'These passes take the team into attacking areas.',
      },
      {
        metric_id: 'xt_added',
        weight: 2,
        reason: 'It measures how much more dangerous each move of the ball makes the attack.',
      },
      {
        metric_id: 'switches',
        weight: 1,
        reason: 'Changing the point of attack uses the space on the far side.',
      },
      {
        metric_id: 'pass_completion_pct',
        weight: 1,
        reason: 'The passing still has to reach a teammate.',
      },
    ],
    thresholds: [],
    minMinutes: MINUTES,
    provenance: PROVENANCE,
  },
  {
    id: 'chance-creating-midfielder',
    label: 'Chance-creating midfielder',
    position: 'DM_CM',
    description: 'A midfielder who sets teammates up to shoot.',
    weights: [
      {
        metric_id: 'xa',
        weight: 3,
        reason: 'The chance quality the passes create is the clearest sign of creativity.',
      },
      {
        metric_id: 'key_passes',
        weight: 2,
        reason: 'Passes that lead to a shot show how often teammates are set up.',
      },
      {
        metric_id: 'passes_into_box',
        weight: 2,
        reason: 'Finding a teammate inside the box is where chances come from.',
      },
      {
        metric_id: 'progressive_carries',
        weight: 1,
        reason: 'Carrying forward gets closer to the pass that matters.',
      },
    ],
    thresholds: [],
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
    id: 'chance-creating-attacker',
    label: 'Chance-creating attacker',
    position: 'AM_W',
    description: 'An attacking midfielder or winger who creates chances for others.',
    weights: [
      {
        metric_id: 'xa',
        weight: 3,
        reason: 'The chance quality the passes create is the clearest sign of creativity.',
      },
      {
        metric_id: 'key_passes',
        weight: 3,
        reason: 'Passes that lead to a shot show how often teammates are set up.',
      },
      {
        metric_id: 'passes_into_box',
        weight: 2,
        reason: 'Finding a teammate inside the box is where chances come from.',
      },
      {
        metric_id: 'xt_added',
        weight: 1,
        reason: 'Making the attack more dangerous counts before the final pass too.',
      },
    ],
    thresholds: [],
    minMinutes: MINUTES,
    provenance: PROVENANCE,
  },
  {
    id: 'goal-scoring-attacker',
    label: 'Goal-scoring attacker',
    position: 'AM_W',
    description: 'An attacking midfielder or winger who scores goals.',
    weights: [
      {
        metric_id: 'npxg',
        weight: 3,
        reason: 'The quality of chances reached shows if the goals will keep coming.',
      },
      {
        metric_id: 'np_goals',
        weight: 2,
        reason: 'Goals, without penalties, are the output.',
      },
      {
        metric_id: 'box_touches',
        weight: 2,
        reason: 'Goals from wide or behind the striker need time in the box.',
      },
      {
        metric_id: 'np_shots',
        weight: 1,
        reason: 'Volume of shots adds to the chances.',
      },
    ],
    thresholds: [],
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
  {
    id: 'creative-striker',
    label: 'Creative striker',
    position: 'ST',
    description: 'A striker who makes chances for others as well as taking them.',
    weights: [
      {
        metric_id: 'xa',
        weight: 3,
        reason: 'Creating for teammates is what sets this type apart.',
      },
      {
        metric_id: 'key_passes',
        weight: 2,
        reason: 'Passes that lead to a shot show how often teammates are set up.',
      },
      {
        metric_id: 'npxg',
        weight: 2,
        reason: 'A striker still has to reach good chances.',
      },
      {
        metric_id: 'passes_into_box',
        weight: 1,
        reason: 'Passes into the box find runners in the most dangerous area.',
      },
    ],
    thresholds: [],
    minMinutes: MINUTES,
    provenance: PROVENANCE,
  },
];

export function archetypeById(id: string): Archetype | undefined {
  return ARCHETYPES.find((a) => a.id === id);
}
