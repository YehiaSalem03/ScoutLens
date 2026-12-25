/**
 * What the moments screen says and where it puts the step discs.
 *
 * Design position: pure, so every sentence is tested without a browser. A sentence is a list of
 * words and people rather than one string, so each name can link to its profile. All wording is in
 * strings.ts; nothing here is written from anything but the events the API returned.
 */
import { TUNABLES } from '@scoutlens/shared';
import type { Point } from '@/components/pitch/coords';
import type { Moment, MomentAction, MomentPerson, MomentStep } from '@/lib/api';
import { strings } from '@/lib/strings';

const M = strings.replay.moments;
const S = M.step;

/** A run of words, or a person to link. */
export type Part = string | MomentPerson;

export const FILTERS = ['all', 'goal', 'counter', 'high_win', 'set_piece', 'big_chance'] as const;
export type MomentFilter = (typeof FILTERS)[number];

/** How many early steps of a long move fold away. Folding a single one would save no room. */
export function hiddenSteps(total: number): number {
  const over = total - TUNABLES.replay.moments.visibleSteps.value;
  return over >= 2 ? over : 0;
}

export function filterMoments(moments: readonly Moment[], filter: MomentFilter): Moment[] {
  return filter === 'all' ? [...moments] : moments.filter((m) => m.tags.includes(filter));
}

/** The linked moment; an unknown or missing id opens the first goal, else the first moment. */
export function pickMoment(moments: readonly Moment[], id: number | null): Moment | null {
  return moments.find((m) => m.id === id) ?? moments.find((m) => m.goal) ?? moments[0] ?? null;
}

/** The short name of the kind of attack. Open play that did not score is listed for its chance. */
export function momentLabel(m: Moment): string {
  return m.origin === 'open_play' && !m.goal ? M.bigChance : M.origins[m.origin];
}

export const nameOf = (person: MomentPerson | null): string => person?.name ?? M.unknownPlayer;

/** The first words of the header. A penalty names the foul; open play says how it began. */
export function momentTitle(m: Moment): Part[] {
  if (m.origin === 'penalty') {
    const by = m.foul?.by ?? null;
    const on = m.foul?.on ?? null;
    if (by && on) return [M.penaltyFoulBy, by, M.penaltyFoulOn, on];
    if (by) return [M.penaltyAgainst, by];
    return [M.origins.penalty];
  }
  if (m.origin !== 'open_play') return [M.origins[m.origin]];
  const after = M.after[m.start.how];
  let title: string = M.origins.open_play;
  if (m.passes > 0) title += `, ${M.passes(m.passes)}`;
  if (after) title += ` ${after}`;
  return [title];
}

/** The figures of the move, without xG (the screen adds it with its explanation). Zeros are left out. */
export function momentFacts(m: Moment): string[] {
  const seconds = Math.round(m.seconds);
  return [
    seconds > 0 ? M.seconds(seconds) : null,
    // Open play already counts its passes in the title.
    m.passes > 0 && m.origin !== 'open_play' ? M.passes(m.passes) : null,
    m.metres_gained > 0 ? M.gained(m.metres_gained) : null,
  ].filter((f): f is string => f !== null);
}

const metresOf = (a: MomentAction): number =>
  a.end_x === null || a.end_y === null
    ? 0
    : Math.hypot(a.end_x - a.x, a.end_y - a.y) / TUNABLES.progressive.yardsPerMetre.value;

/** A carry shorter than this is a touch to set up the next action, not something to read about. */
const MIN_CARRY_METRES = 3;

/** Starts that are themselves a kick or throw, so the first pass is not a second action. */
const RESTARTS: ReadonlySet<Moment['start']['how']> = new Set([
  'corner',
  'free_kick',
  'throw_in',
  'goal_kick',
  'kick_off',
]);

function openingOf(m: Moment): Part[] {
  const { how, lost_by: lost } = m.start;
  if (how === 'penalty') return [];
  const verb = S.opening[how] ?? (lost ? S.wins : null);
  if (!verb) return [];
  if (!lost) return [verb];
  const words = S.lost[lost.how];
  if (how === 'interception' && lost.how === 'pass' && lost.player)
    return [S.interceptsPassBy, lost.player];
  if (!lost.player) return [verb + words.alone];
  return [verb + words.before, lost.player, ...(words.after ? [words.after] : [])];
}

const styleOf = (a: MomentAction): 'plain' | 'cross' | 'through' =>
  a.cross ? 'cross' : a.through_ball ? 'through' : 'plain';

/** Who got the step's last pass: the next step's player, unless that step is not a reception. */
function receiverAfter(m: Moment, index: number): MomentPerson | null {
  const step = m.steps[index]!;
  const next = m.steps[index + 1];
  if (!next?.player || next.player.player_id === step.player?.player_id) return null;
  // The penalty kick follows the foul, not a pass; an own goal's scorer is the other team's.
  if (m.origin === 'penalty' && index + 1 === m.steps.length - 1) return null;
  if (next.actions[0]?.kind === 'own_goal') return null;
  return next.player;
}

function shotWords(m: Moment, index: number, action: MomentAction): string {
  if (action.idx !== m.id) return S.shoots;
  const result = m.goal ? S.scores : S.shoots + (S.outcomes[m.outcome ?? ''] ?? '');
  if (m.origin === 'penalty' && index === m.steps.length - 1) return S.takesPenalty(result);
  if (m.origin === 'direct_free_kick') return S.fromFreeKick(result);
  return result;
}

/** "a, b and c": the actions of a step read as one English sentence. */
function joined(clauses: readonly Part[][]): Part[] {
  return clauses.flatMap((c, i) =>
    i === 0 ? c : [i === clauses.length - 1 ? S.and : S.then, ...c],
  );
}

/** One step as a sentence: who, then what he did in order. */
export function stepParts(m: Moment, index: number): Part[] {
  const step: MomentStep = m.steps[index]!;
  if (step.actions.some((a) => a.kind === 'own_goal'))
    return [S.ownGoalBy, step.player ?? M.unknownPlayer];

  const clauses: Part[][] = [];
  if (index === 0) {
    const opening = openingOf(m);
    if (opening.length > 0) clauses.push(opening);
  }
  const passes = step.actions.filter((a) => a.kind === 'pass');
  const first = step.actions[0];
  const restart = index === 0 && RESTARTS.has(m.start.how) && first?.kind === 'pass' ? first : null;
  let carried = 0;
  const endCarry = () => {
    if (carried >= MIN_CARRY_METRES) clauses.push([S.carries(Math.round(carried))]);
    carried = 0;
  };
  for (const action of step.actions) {
    if (action.kind === 'carry') {
      carried += metresOf(action);
      continue;
    }
    if (action.kind === 'win' || action.kind === 'other') continue;
    endCarry();
    if (action.kind === 'dribble') clauses.push([action.completed ? S.beatsMan : S.triesMan]);
    else if (action.kind === 'shot') clauses.push([shotWords(m, index, action)]);
    else {
      const style = styleOf(action);
      const receiver = action === passes.at(-1) ? receiverAfter(m, index) : null;
      if (action === restart) {
        // The opening already says the kick was taken: only what came of it is left to tell.
        if (!action.completed) clauses[0]!.push(S.notReached);
        else if (receiver) clauses[0]!.push(S.finding, receiver);
      } else if (!action.completed) clauses.push([S.missed[style]]);
      else if (receiver) clauses.push([S.passTo[style], receiver]);
      else clauses.push([S.pass[style]]);
    }
  }
  endCarry();
  const won = step.actions.some((a) => a.kind === 'win');
  // The foul that won the penalty belongs to the fouled player's step, just before the kick.
  const foul = m.origin === 'penalty' && index === m.steps.length - 2 ? m.foul : null;
  const by = foul?.on && foul.on.player_id === step.player?.player_id ? foul.by : null;
  if (clauses.length === 0 && (won || !by)) clauses.push([won ? S.winsIt : S.touch]);
  if (by) clauses.push([S.fouledBy, by]);

  return [step.player ?? M.unknownPlayer, ' ', ...joined(clauses)];
}

/** The side a step's player is on: an own goal's scorer is not on the side it counts for. */
export function stepSide(m: Moment, step: MomentStep): Moment['side'] {
  if (!step.actions.some((a) => a.kind === 'own_goal')) return m.side;
  return m.side === 'home' ? 'away' : 'home';
}

export const plainText = (parts: readonly Part[]): string =>
  parts.map((p) => (typeof p === 'string' ? p : p.name)).join('');

/** The action of a step that the "most valuable pass" note is about. */
export function bestPassXt(step: MomentStep): number | null {
  const values = step.actions.flatMap((a) => (a.kind === 'pass' && a.xt !== null ? [a.xt] : []));
  return values.length > 0 ? Math.max(...values) : null;
}

/**
 * Moves discs that would cover each other apart, in pitch units, keeping every one of them: the
 * earlier disc stays put and a later one takes the nearest free spot on a widening ring. No centre
 * comes closer than `margin` to an edge, so a disc at a corner flag is still drawn whole.
 */
export function placeDiscs(
  points: readonly Point[],
  gap: number,
  bounds: { width: number; height: number },
  margin: number,
): Point[] {
  const placed: Point[] = [];
  const free = (p: Point) => placed.every((q) => Math.hypot(p.x - q.x, p.y - q.y) >= gap - 1e-6);
  const clamp = (v: number, size: number) => Math.min(size - margin, Math.max(margin, v));
  const inside = (p: Point) =>
    p.x === clamp(p.x, bounds.width) && p.y === clamp(p.y, bounds.height);
  for (const raw of points) {
    const point = { x: clamp(raw.x, bounds.width), y: clamp(raw.y, bounds.height) };
    let spot = point;
    for (let ring = 1; !free(spot) && ring <= points.length; ring += 1) {
      const radius = ring * gap;
      const slots = ring * 8;
      for (let i = 0; i < slots; i += 1) {
        const angle = (2 * Math.PI * i) / slots;
        const candidate = {
          x: point.x + radius * Math.cos(angle),
          y: point.y + radius * Math.sin(angle),
        };
        if (inside(candidate) && free(candidate)) {
          spot = candidate;
          break;
        }
      }
    }
    placed.push(spot);
  }
  return placed;
}
