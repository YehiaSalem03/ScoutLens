/**
 * Speed on the ball: how quickly a player runs when he carries it, read only as a percentile.
 *
 * A carry has no duration in the data, so it lasts until the next event of the same match and
 * period. Short or brief carries are left out, because a second of timing error swamps them. A
 * player's figure is the 75th percentile of the speeds that remain: how fast he goes when he does
 * run, without one lucky burst deciding it. It says nothing about running without the ball or about
 * top speed, so no speed is ever shown, only where it stands among players of his position.
 *
 * These numbers are not in tunables.ts on purpose: the figure is worked out by the API when asked
 * and changes no built data, so it must not move the versions that saved answers hang on. They are
 * the definition the benchmark measured (python -m ml similarity speed), not knobs to turn.
 */
export const BALL_SPEED = {
  id: 'speed_on_ball',
  label: 'Speed on the ball',
  /** Shortest carry counted, on a 105 x 68 m pitch. */
  minCarryMetres: 10,
  /** Briefest carry counted. */
  minCarrySeconds: 2,
  /** Which of a player's carry speeds is his figure. */
  quantile: 0.75,
  /** Counted carries a player needs for a figure. */
  minCarries: 20,
  /** Counted carries each half of his season needs before the two halves are compared. */
  minHalfCarries: 10,
  /** Metres per unit of the data's 120 x 80 pitch. */
  metresPerX: 105 / 120,
  metresPerY: 68 / 80,
} as const;
