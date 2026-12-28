/**
 * VAEP (valuing actions by estimating probabilities, Decroos et al. 2019): events to actions, game-state
 * features, and the value of an action from two probabilities.
 *
 * Design position: this file is a line-for-line port of data/ml/ml/vaep/{actions,features,labels}.py. Two
 * hand-written encoders would drift silently (a swapped one-hot column still gives plausible values), so the
 * parity fixture exported by Python (synthetic events, no StatsBomb rows) pins actions, features and values here
 * to 1e-5. The models themselves are ONNX files scored in vaep-onnx.ts.
 */
import { join } from 'node:path';
import { REPO_ROOT } from '../paths.ts';

/** Where `python -m ml vaep export` writes the ONNX models, the manifest and the parity fixture. */
export const VAEP_EXPORT_DIR = join(REPO_ROOT, 'data', 'ml', 'exports', 'vaep');

export const ACTION_TYPES = [
  'pass',
  'cross',
  'corner',
  'free_kick',
  'throw_in',
  'goal_kick',
  'carry',
  'take_on',
  'shot',
  'shot_penalty',
  'tackle',
  'interception',
  'clearance',
  'block',
  'recovery',
  'keeper',
  'foul',
  'bad_touch',
  'aerial_lost',
] as const;
export type ActionType = (typeof ACTION_TYPES)[number];

/** Event types the mapping reads; everything else (receipts, pressures, ...) is not an action. */
export const ACTION_EVENT_TYPES = [
  'Pass',
  'Carry',
  'Dribble',
  'Shot',
  'Duel',
  'Interception',
  'Clearance',
  'Block',
  'Ball Recovery',
  'Goal Keeper',
  'Foul Committed',
  'Miscontrol',
  'Dispossessed',
  'Own Goal Against',
] as const;

/** The profile group of each action type: how the product splits a player's VAEP. */
export const ACTION_GROUPS: Readonly<Record<string, readonly ActionType[]>> = {
  pass: ['pass', 'cross', 'corner', 'free_kick', 'throw_in', 'goal_kick'],
  carry: ['carry'],
  dribble: ['take_on'],
  shot: ['shot', 'shot_penalty'],
  defend: ['tackle', 'interception', 'clearance', 'block', 'recovery', 'aerial_lost'],
  other: ['keeper', 'foul', 'bad_touch'],
};

export function groupOf(type: ActionType): string {
  for (const [g, names] of Object.entries(ACTION_GROUPS)) if (names.includes(type)) return g;
  throw new Error(`no group for action type ${type}`);
}

const TYPE_ID: Readonly<Record<string, number>> = Object.fromEntries(
  ACTION_TYPES.map((t, i) => [t, i]),
);
const FAIL = 0;
const SUCCESS = 1;
const OWN_GOAL = 2;
const PITCH_L = 120;
const PITCH_W = 80;
const GOAL_Y = 40;
const STATES = 3;
const WON = new Set(['Won', 'Success In Play', 'Success Out']);
const GK_CONCEDED = new Set(['Goal Conceded', 'Penalty Conceded']);
const PASS_TYPE_ACTION: Readonly<Record<string, ActionType>> = {
  Corner: 'corner',
  'Throw-in': 'throw_in',
  'Goal Kick': 'goal_kick',
  'Free Kick': 'free_kick',
};
const MOVE_TYPES = new Set<ActionType>([
  'pass',
  'cross',
  'corner',
  'free_kick',
  'throw_in',
  'goal_kick',
  'carry',
  'shot',
  'shot_penalty',
]);
const SIMPLE: Readonly<Record<string, ActionType>> = {
  Interception: 'interception',
  Clearance: 'clearance',
  Block: 'block',
  'Ball Recovery': 'recovery',
  'Goal Keeper': 'keeper',
  'Foul Committed': 'foul',
  Miscontrol: 'bad_touch',
  Dispossessed: 'bad_touch',
  'Own Goal Against': 'bad_touch',
};

/** The columns of an `events` row (joined with shots.is_penalty) that the mapping reads. */
export interface RawEvent {
  event_id: string;
  match_id: number;
  idx: number;
  period: number;
  minute: number;
  second: number;
  team_id: number | null;
  player_id: number | null;
  type: string;
  outcome: string | null;
  x: number | null;
  y: number | null;
  end_x: number | null;
  end_y: number | null;
  body_part: string | null;
  pass_type: string | null;
  pass_cross: boolean | null;
  duel_type: string | null;
  gk_type: string | null;
  card: string | null;
  is_penalty: boolean;
}

export interface Action {
  event_id: string;
  match_id: number;
  idx: number;
  period: number;
  time_s: number;
  team_id: number;
  /** -1 when the event has no player. */
  player_id: number;
  type_id: number;
  result: number;
  body: number;
  x: number;
  y: number;
  end_x: number;
  end_y: number;
}

function actionType(e: RawEvent): ActionType | null {
  switch (e.type) {
    case 'Pass':
      if (e.outcome === 'Injury Clearance') return null;
      if (e.pass_type !== null && e.pass_type in PASS_TYPE_ACTION)
        return PASS_TYPE_ACTION[e.pass_type] as ActionType;
      return e.pass_cross === true ? 'cross' : 'pass';
    case 'Carry':
      return 'carry';
    case 'Dribble':
      return 'take_on';
    case 'Shot':
      return e.is_penalty ? 'shot_penalty' : 'shot';
    case 'Duel':
      if (e.duel_type === 'Tackle') return 'tackle';
      if (e.duel_type === 'Aerial Lost') return 'aerial_lost';
      return null;
    default:
      return SIMPLE[e.type] ?? null;
  }
}

function resultOf(name: ActionType, e: RawEvent): number {
  if (e.type === 'Own Goal Against') return OWN_GOAL;
  switch (name) {
    case 'shot':
    case 'shot_penalty':
      return e.outcome === 'Goal' ? SUCCESS : FAIL;
    case 'tackle':
    case 'interception':
      return e.outcome !== null && WON.has(e.outcome) ? SUCCESS : FAIL;
    case 'pass':
    case 'cross':
    case 'corner':
    case 'free_kick':
    case 'throw_in':
    case 'goal_kick':
    case 'take_on':
      return e.outcome === 'Complete' ? SUCCESS : FAIL;
    case 'aerial_lost':
      return FAIL;
    case 'bad_touch':
      return FAIL;
    case 'keeper':
      return e.gk_type !== null && GK_CONCEDED.has(e.gk_type) ? FAIL : SUCCESS;
    case 'foul':
      return e.card !== null ? FAIL : SUCCESS;
    default:
      return SUCCESS;
  }
}

function bodyOf(part: string | null): number {
  if (part === 'Head') return 1;
  if (part === 'Right Foot' || part === 'Left Foot') return 0;
  return 2;
}

/** Events to actions, ordered by (match_id, idx). Events that are not actions, or lack a place or team, are dropped. */
export function mapEvents(events: readonly RawEvent[]): Action[] {
  const kept = events
    .filter(
      (e) =>
        (ACTION_EVENT_TYPES as readonly string[]).includes(e.type) &&
        e.x !== null &&
        e.y !== null &&
        e.team_id !== null,
    )
    .sort((a, b) => a.match_id - b.match_id || a.idx - b.idx);
  const out: Action[] = [];
  for (const e of kept) {
    const name = actionType(e);
    if (name === null) continue;
    const move = MOVE_TYPES.has(name);
    const x = e.x as number;
    const y = e.y as number;
    out.push({
      event_id: e.event_id,
      match_id: e.match_id,
      idx: e.idx,
      period: e.period,
      time_s: e.minute * 60 + e.second,
      team_id: e.team_id as number,
      player_id: e.player_id ?? -1,
      type_id: TYPE_ID[name] as number,
      result: resultOf(name, e),
      body: bodyOf(e.body_part),
      x,
      y,
      end_x: move && e.end_x !== null ? e.end_x : x,
      end_y: move && e.end_y !== null ? e.end_y : y,
    });
  }
  return out;
}

/** Deterministic fold of a match: ((id * 2654435761) mod 2^32 >> 16) mod k. Same rule as ml/vaep/features.py. */
export function foldOf(matchId: number, k: number): number {
  const mixed = (BigInt(matchId) * 2654435761n) & 0xffffffffn;
  return Number((mixed >> 16n) % BigInt(k));
}

function buildNames(): string[] {
  const names: string[] = [];
  for (let s = 0; s < STATES; s++) {
    const p = `a${s}_`;
    for (const t of ACTION_TYPES) names.push(`${p}type=${t}`);
    for (const r of ['fail', 'success', 'owngoal']) names.push(`${p}result=${r}`);
    for (const b of ['foot', 'head', 'other']) names.push(`${p}body=${b}`);
    for (const n of ['start_x', 'start_y', 'end_x', 'end_y', 'dx', 'dy', 'movement'])
      names.push(`${p}${n}`);
    for (const n of ['start_dist_goal', 'start_angle_goal', 'end_dist_goal', 'end_angle_goal'])
      names.push(`${p}${n}`);
    if (s > 0) names.push(`${p}same_team`, `${p}time_delta`);
  }
  names.push('period', 'time_in_period', 'goals_team', 'goals_opponent', 'goal_diff');
  return names;
}

export const FEATURE_NAMES: readonly string[] = buildNames();
export const FEATURE_WIDTH = FEATURE_NAMES.length;

const clip = (v: number, lo: number, hi: number): number => Math.min(Math.max(v, lo), hi);
const SHOT_IDS = [TYPE_ID['shot'] as number, TYPE_ID['shot_penalty'] as number];

/** Features for actions ordered by (match_id, idx), row-major (n x FEATURE_WIDTH), in float64. */
export function buildFeatures(actions: readonly Action[]): Float64Array {
  const n = actions.length;
  const out = new Float64Array(n * FEATURE_WIDTH);
  const starts = new Int32Array(n);
  let cur = 0;
  for (let i = 0; i < n; i++) {
    if (i > 0 && (actions[i] as Action).match_id !== (actions[i - 1] as Action).match_id) cur = i;
    starts[i] = cur;
  }
  // The two teams of each match (smallest and largest id) and the goals credited to each before every action.
  const lo = new Int32Array(n);
  const hi = new Int32Array(n);
  const goalsLo = new Float64Array(n);
  const goalsHi = new Float64Array(n);
  for (let s = 0; s < n;) {
    let e = s;
    let tLo = Infinity;
    let tHi = -Infinity;
    while (e < n && (actions[e] as Action).match_id === (actions[s] as Action).match_id) {
      const t = (actions[e] as Action).team_id;
      tLo = Math.min(tLo, t);
      tHi = Math.max(tHi, t);
      e++;
    }
    let cLo = 0;
    let cHi = 0;
    for (let i = s; i < e; i++) {
      const a = actions[i] as Action;
      lo[i] = tLo;
      hi[i] = tHi;
      goalsLo[i] = cLo;
      goalsHi[i] = cHi;
      const other = a.team_id === tLo ? tHi : tLo;
      const scorer =
        SHOT_IDS.includes(a.type_id) && a.result === SUCCESS
          ? a.team_id
          : a.result === OWN_GOAL
            ? other
            : -1;
      if (scorer === tLo) cLo++;
      else if (scorer !== -1) cHi++;
    }
    s = e;
  }
  for (let i = 0; i < n; i++) {
    const a0 = actions[i] as Action;
    let c = i * FEATURE_WIDTH;
    for (let s = 0; s < STATES; s++) {
      const a = actions[Math.max(i - s, starts[i] as number)] as Action;
      const flip = a.team_id !== a0.team_id;
      const sx = clip(flip ? PITCH_L - a.x : a.x, 0, PITCH_L);
      const sy = clip(flip ? PITCH_W - a.y : a.y, 0, PITCH_W);
      const ex = clip(flip ? PITCH_L - a.end_x : a.end_x, 0, PITCH_L);
      const ey = clip(flip ? PITCH_W - a.end_y : a.end_y, 0, PITCH_W);
      for (let t = 0; t < ACTION_TYPES.length; t++) out[c++] = a.type_id === t ? 1 : 0;
      for (let r = 0; r < 3; r++) out[c++] = a.result === r ? 1 : 0;
      for (let b = 0; b < 3; b++) out[c++] = a.body === b ? 1 : 0;
      const dx = ex - sx;
      const dy = ey - sy;
      out[c++] = sx;
      out[c++] = sy;
      out[c++] = ex;
      out[c++] = ey;
      out[c++] = dx;
      out[c++] = dy;
      out[c++] = Math.sqrt(dx * dx + dy * dy);
      for (const [px, py] of [
        [sx, sy],
        [ex, ey],
      ] as const) {
        const gx = PITCH_L - px;
        const gy = Math.abs(py - GOAL_Y);
        out[c++] = Math.sqrt(gx * gx + gy * gy);
        out[c++] = Math.atan2(gy, gx);
      }
      if (s > 0) {
        out[c++] = a.team_id === a0.team_id ? 1 : 0;
        out[c++] = Math.max(a0.time_s - a.time_s, 0);
      }
    }
    out[c++] = a0.period;
    out[c++] = a0.time_s - (a0.period === 2 ? 2700 : 0);
    const isLo = a0.team_id === lo[i];
    const own = isLo ? (goalsLo[i] as number) : (goalsHi[i] as number);
    const opp = isLo ? (goalsHi[i] as number) : (goalsLo[i] as number);
    out[c++] = own;
    out[c++] = opp;
    out[c] = own - opp;
  }
  return out;
}

export interface VaepPriors {
  penalty: number;
  corner: number;
}

export interface ActionValues {
  offensive: Float64Array;
  defensive: Float64Array;
  vaep: Float64Array;
}

/**
 * Offensive, defensive and total value of each action from the probabilities of the state after it (ml/vaep/labels.py).
 * The before-value is the previous action's probability for the same team (swapped when possession changed), and 0
 * after a goal, a period change or a gap longer than `samePhaseSeconds`; penalties and corners start from their prior.
 */
export function actionValues(
  actions: readonly Action[],
  pScore: ArrayLike<number>,
  pConcede: ArrayLike<number>,
  priors: VaepPriors,
  samePhaseSeconds: number,
): ActionValues {
  const n = actions.length;
  const offensive = new Float64Array(n);
  const defensive = new Float64Array(n);
  const vaep = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = actions[i] as Action;
    const p = i > 0 ? (actions[i - 1] as Action) : null;
    let prevS = 0;
    let prevC = 0;
    if (p !== null && p.match_id === a.match_id) {
      const same = p.team_id === a.team_id;
      prevS = same ? (pScore[i - 1] as number) : (pConcede[i - 1] as number);
      prevC = same ? (pConcede[i - 1] as number) : (pScore[i - 1] as number);
      const tooLong = Math.abs(a.time_s - p.time_s) > samePhaseSeconds || p.period !== a.period;
      const wasGoal = SHOT_IDS.includes(p.type_id) && p.result === SUCCESS;
      if (tooLong || wasGoal) {
        prevS = 0;
        prevC = 0;
      }
    }
    if (a.type_id === TYPE_ID['shot_penalty']) prevS = priors.penalty;
    if (a.type_id === TYPE_ID['corner']) prevS = priors.corner;
    offensive[i] = (pScore[i] as number) - prevS;
    defensive[i] = -((pConcede[i] as number) - prevC);
    vaep[i] = (offensive[i] as number) + (defensive[i] as number);
  }
  return { offensive, defensive, vaep };
}
