'use client';

/**
 * One move on the pitch: who is who by initials and a few name tags, and a ball that travels every
 * pass, carry and shot of the step being shown, into the net when it is a goal.
 */
import { m as motion } from 'motion/react';
import { ChalkPath, linePath } from '@/components/motion/ChalkPath';
import {
  PITCH_LENGTH,
  PITCH_WIDTH,
  viewBoxFor,
  type Orientation,
  type Point,
} from '@/components/pitch/coords';
import { Pitch, usePitch } from '@/components/pitch/Pitch';
import type { Moment, MomentAction, MomentPerson, MomentStep } from '@/lib/api';
import { strings } from '@/lib/strings';
import { hiddenSteps, nameOf, placeDiscs, stepSide } from './moments-model';
import {
  beside,
  freeSpot,
  initials,
  tagName,
  type Box,
  type Leg,
  type StepPlan,
} from './moments-playback';

const M = strings.replay.moments;

export const SIDE_COLOR = { home: 'var(--magnet-red)', away: 'var(--magnet-blue)' } as const;
export const SHOT_COLOR = 'var(--handle, var(--magnet-yellow))';
const DISC_RADIUS = 2.7;
const MARK_RADIUS = 1.8;
const BALL_RADIUS = 1.1;
/** Name tags, in pitch units: large enough to read on a phone. */
const TAG_FONT = 2.9;
const TAG_HEIGHT = 4.4;
const GOAL_FONT = 8;
const NET_DEPTH = 3;
const GOAL_HALF_WIDTH = 4;

/** How strongly a step is drawn: the current one in full, long-ago ones faint. */
function opacityOf(n: number, current: number | null, early: boolean): number {
  if (current === n) return 1;
  if (early) return 0.2;
  return current === null ? 1 : 0.35;
}

/** Solid for a pass, dashed for a carry, yellow for the shot. */
function ActionLine({
  action,
  color,
  draw,
}: {
  action: MomentAction;
  color: string;
  /** Chalk the line on as the ball travels it: only the step just chosen. */
  draw: Leg | undefined;
}) {
  const { project } = usePitch();
  // An own goal has no line: its ring goes round the disc, wherever that was placed.
  if (action.kind === 'own_goal' || action.end_x === null || action.end_y === null) return null;
  const a = project(action.x, action.y);
  const b = project(action.end_x, action.end_y);
  const d = linePath(a.x, a.y, b.x, b.y);
  const shot = action.kind === 'shot';
  const carry = action.kind === 'carry';
  const stroke = shot ? SHOT_COLOR : color;
  const width = shot ? 1 : 0.7;
  // A dashed line cannot chalk itself on: the drawing effect uses the dash pattern.
  return draw && !carry ? (
    <ChalkPath
      d={d}
      stroke={stroke}
      strokeWidth={width}
      delay={draw.at / 1000}
      duration={draw.ms / 1000}
    />
  ) : (
    <path
      d={d}
      fill="none"
      stroke={stroke}
      strokeWidth={width}
      strokeLinecap="round"
      strokeDasharray={carry ? '1.8 1.4' : undefined}
    />
  );
}

function Positions({ moment }: { moment: Moment }) {
  const { project } = usePitch();
  const own = SIDE_COLOR[moment.side];
  const other = SIDE_COLOR[moment.side === 'home' ? 'away' : 'home'];
  return (
    <g data-testid="moment-positions">
      {(moment.positions ?? []).map((p, i) => {
        const at = project(p.x, p.y);
        const paint = p.teammate
          ? { fill: own, stroke: own, strokeWidth: 0.4 }
          : { fill: 'var(--slate-2)', stroke: other, strokeWidth: 0.7 };
        const title = <title>{M.positions.mark(nameOf(p.player), p.teammate, p.keeper)}</title>;
        return p.keeper ? (
          <rect
            key={i}
            data-keeper=""
            x={at.x - MARK_RADIUS}
            y={at.y - MARK_RADIUS}
            width={MARK_RADIUS * 2}
            height={MARK_RADIUS * 2}
            {...paint}
          >
            {title}
          </rect>
        ) : (
          <circle key={i} cx={at.x} cy={at.y} r={MARK_RADIUS} {...paint}>
            {title}
          </circle>
        );
      })}
    </g>
  );
}

/** Pitch coordinates to the drawing's, without the pitch's clamp: the net is past the line. */
function place(p: Point, orientation: Orientation): Point {
  return orientation === 'horizontal' ? { x: p.x, y: p.y } : { x: p.y, y: PITCH_LENGTH - p.x };
}

/** A ball resting on a disc would hide the initials: it sits at the disc's edge, facing `toward`. */
function offDiscs(p: Point, toward: Point, discs: readonly Point[]): Point {
  const reach = DISC_RADIUS + BALL_RADIUS;
  const disc = discs.find((d) => Math.hypot(p.x - d.x, p.y - d.y) < reach);
  if (!disc) return p;
  let [dx, dy] = [toward.x - disc.x, toward.y - disc.y];
  if (Math.hypot(dx, dy) < 0.1) [dx, dy] = [1, 1];
  const length = Math.hypot(dx, dy);
  return { x: disc.x + (dx / length) * reach, y: disc.y + (dy / length) * reach };
}

/** Where the ball is for a step: a single spot at rest, or its way there with the times of it. */
function ballPath(
  plan: readonly StepPlan[],
  moment: Moment,
  current: number | null,
  travel: boolean,
  orientation: Orientation,
  discs: readonly Point[],
): { points: Point[]; times: number[]; ms: number } {
  const at = (p: Point) => place(p, orientation);
  const rest = (p: Point, toward: Point) =>
    p.x > PITCH_LENGTH ? at(p) : offDiscs(at(p), at(toward), discs);
  const startOf = (i: number): Point => {
    const first = moment.steps[i]?.actions[0];
    return first ? { x: first.x, y: first.y } : { x: PITCH_LENGTH / 2, y: PITCH_WIDTH / 2 };
  };
  if (current === null) {
    const leg = plan[0]?.legs[0];
    return { points: [rest(startOf(0), leg?.to ?? startOf(0))], times: [], ms: 0 };
  }
  const step = plan[current - 1]!;
  const points: Point[] = [];
  const times: number[] = [];
  const add = (p: Point, time: number) => {
    points.push(p);
    times.push(time);
  };
  const first = step.legs[0];
  const open = first ? rest(first.from, first.to) : rest(startOf(current - 1), startOf(current));
  const before = plan[current - 2]?.legs.at(-1);
  // Onto this step's player from where the last one left it, then a beat while the disc lights.
  add(before ? rest(before.to, before.from) : open, 0);
  add(open, step.lead * 0.45);
  add(open, step.lead);
  for (const leg of step.legs) {
    add(rest(leg.from, leg.to), leg.at);
    add(rest(leg.to, leg.from), leg.at + leg.ms);
  }
  const ms = times.at(-1)!;
  if (!travel || ms <= 0) return { points: [points.at(-1)!], times: [], ms: 0 };
  return { points, times: times.map((t) => t / ms), ms };
}

function Ball({ path }: { path: ReturnType<typeof ballPath> }) {
  const end = path.points.at(-1)!;
  const moving = path.ms > 0;
  return (
    <motion.g
      data-testid="moment-ball"
      data-x={end.x}
      data-y={end.y}
      aria-hidden="true"
      initial={moving ? { x: path.points[0]!.x, y: path.points[0]!.y } : false}
      animate={{
        x: moving ? path.points.map((p) => p.x) : end.x,
        y: moving ? path.points.map((p) => p.y) : end.y,
      }}
      transition={
        moving ? { duration: path.ms / 1000, times: path.times, ease: 'linear' } : { duration: 0 }
      }
    >
      <circle r={BALL_RADIUS * 2} fill="#fff" fillOpacity={0.3} />
      <circle r={BALL_RADIUS} fill="#fff" stroke="#111" strokeWidth={0.3} />
    </motion.g>
  );
}

/** The goal being attacked, with its netting; it lights up when the ball is in it. */
function Net({ lit }: { lit: boolean }) {
  const { orientation } = usePitch();
  const at = (x: number, y: number) => place({ x, y }, orientation);
  const [near, far] = [PITCH_WIDTH / 2 - GOAL_HALF_WIDTH, PITCH_WIDTH / 2 + GOAL_HALF_WIDTH];
  const back = PITCH_LENGTH + NET_DEPTH;
  const line = (a: Point, b: Point) => `M${a.x} ${a.y}L${b.x} ${b.y}`;
  const mesh = [1, 2, 3].map((i) => {
    const y = near + (i * (far - near)) / 4;
    return line(at(PITCH_LENGTH, y), at(back, y));
  });
  const depth = [1, 2].map((i) => {
    const x = PITCH_LENGTH + (i * NET_DEPTH) / 3;
    return line(at(x, near), at(x, far));
  });
  const frame = [at(PITCH_LENGTH, near), at(back, near), at(back, far), at(PITCH_LENGTH, far)];
  return (
    <g
      aria-hidden="true"
      data-testid="moment-net"
      data-lit={lit ? '' : undefined}
      fill="none"
      stroke={lit ? 'var(--handle, var(--magnet-yellow))' : 'var(--chalk-2)'}
    >
      <path
        d={`M${frame.map((p) => `${p.x} ${p.y}`).join('L')}`}
        strokeWidth={lit ? 0.8 : 0.45}
        fill={lit ? 'var(--handle, var(--magnet-yellow))' : 'none'}
        fillOpacity={0.3}
      />
      <path d={[...mesh, ...depth].join('')} strokeWidth={0.2} />
    </g>
  );
}

interface Tag {
  key: string;
  text: string;
  /** The disc it names. */
  at: Point;
  radius: number;
}

function NameTag({ tag, box }: { tag: Tag; box: Box }) {
  const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const away = Math.hypot(centre.x - tag.at.x, centre.y - tag.at.y);
  return (
    <g data-testid="moment-tag">
      {/* A tag that had to move off keeps a thread to its disc. */}
      {away > tag.radius + box.width / 2 + 2 && (
        <path
          d={linePath(tag.at.x, tag.at.y, centre.x, centre.y)}
          stroke="var(--chalk)"
          strokeWidth={0.25}
          opacity={0.7}
        />
      )}
      <rect {...box} rx={1.2} fill="var(--board)" stroke="var(--chalk-2)" strokeWidth={0.2} />
      <text
        x={centre.x}
        y={centre.y}
        dy="0.35em"
        textAnchor="middle"
        fill="var(--chalk)"
        fontSize={TAG_FONT}
        fontWeight={700}
      >
        {tag.text}
      </text>
    </g>
  );
}

const tagSize = (text: string) => ({
  width: text.length * TAG_FONT * 0.6 + 2,
  height: TAG_HEIGHT,
});

const square = (p: Point, r: number): Box => ({
  x: p.x - r,
  y: p.y - r,
  width: 2 * r,
  height: 2 * r,
});

function Move({
  moment,
  plan,
  current,
  expanded,
  travel,
  scored,
}: {
  moment: Moment;
  plan: readonly StepPlan[];
  current: number | null;
  expanded: boolean;
  travel: boolean;
  /** The ball is in the net. */
  scored: boolean;
}) {
  const { project, orientation } = usePitch();
  const color = SIDE_COLOR[moment.side];
  const other = SIDE_COLOR[moment.side === 'home' ? 'away' : 'home'];
  const hidden = hiddenSteps(moment.steps.length);
  const early = (n: number) => !expanded && n <= hidden;
  // The first step and the one being played are drawn folded or not: both are named.
  const numbered = moment.steps.filter(
    (s) => (!early(s.n) || s.n === 1 || s.n === current) && s.actions.length > 0,
  );
  const box = viewBoxFor(orientation);
  const discs = placeDiscs(
    numbered.map((s) => project(s.actions[0]!.x, s.actions[0]!.y)),
    DISC_RADIUS * 2,
    box,
    DISC_RADIUS + 1,
  );
  const discOf = (step: MomentStep | undefined) => (step ? discs[numbered.indexOf(step)] : null);

  // Who lost the ball, marked beside whoever won it.
  const lost = moment.start.lost_by?.player ?? null;
  const won = discs[0];
  const loser =
    lost && won
      ? placeDiscs([won, { x: won.x - 1, y: won.y + 1 }], DISC_RADIUS * 2, box, DISC_RADIUS)[1]!
      : null;

  const path = ballPath(plan, moment, current, travel, orientation, discs);
  const goalMouth = place({ x: PITCH_LENGTH, y: PITCH_WIDTH / 2 }, orientation);

  // Three names at most: who started it, who had the last say, and who has the ball (or, before
  // the move is under way, who lost it). One name per player.
  const tags: Tag[] = [];
  const named = new Set<number>();
  const name = (
    key: string,
    person: MomentPerson | null | undefined,
    at: Point | null | undefined,
    text?: (who: string) => string,
  ) => {
    if (!person || !at || named.has(person.player_id)) return;
    named.add(person.player_id);
    const who = tagName(person);
    tags.push({ key, text: text ? text(who) : who, at, radius: DISC_RADIUS });
  };
  const holder = current === null ? undefined : moment.steps[current - 1];
  const scorerStep = moment.steps.findLast((s) => s.player?.player_id === moment.player?.player_id);
  name('first', moment.steps[0]?.player, discOf(moment.steps[0]));
  name('scorer', moment.player, discOf(scorerStep));
  if ((current ?? 1) === 1) name('lost', lost, loser, M.lostTag);
  else name('holder', holder?.player, discOf(holder));

  const taken: Box[] = [
    ...discs.map((d) => square(d, DISC_RADIUS + 0.3)),
    ...(loser ? [square(loser, DISC_RADIUS)] : []),
    square(goalMouth, GOAL_HALF_WIDTH + 2),
    square(path.points.at(-1)!, BALL_RADIUS * 2),
  ];
  const placed = tags.map((tag) => {
    const size = tagSize(tag.text);
    const spot = freeSpot(size, beside(tag.at, tag.radius, size), taken, box);
    taken.push(spot);
    return { tag, spot };
  });

  let banner: Box | null = null;
  const word = moment.own_goal ? M.ownGoalWord : M.goalWord;
  if (scored) {
    const size = { width: word.length * GOAL_FONT * 0.7 + 4, height: GOAL_FONT + 3 };
    const want = [
      { x: 96, y: 14 },
      { x: 96, y: 66 },
      { x: 86, y: 40 },
    ].map((p) => place(p, orientation));
    banner = freeSpot(size, want, taken, box);
  }

  return (
    <>
      <Net lit={scored} />
      {/* Under the lines: the marks by the goal would otherwise cover the shot. */}
      {current === moment.steps.length && <Positions moment={moment} />}
      {moment.steps.map((s) => (
        <g
          key={s.n}
          data-testid="moment-step"
          data-current={current === s.n ? '' : undefined}
          opacity={opacityOf(s.n, current, early(s.n))}
        >
          {s.actions.map((action) => (
            <ActionLine
              // A new key when the step is chosen, so its lines draw again.
              key={`${action.idx}-${current === s.n}`}
              action={action}
              color={color}
              draw={
                travel && current === s.n
                  ? plan[s.n - 1]?.legs.find((l) => l.idx === action.idx)
                  : undefined
              }
            />
          ))}
        </g>
      ))}
      {loser && (
        <g data-testid="moment-lost" textAnchor="middle" opacity={(current ?? 1) === 1 ? 1 : 0.35}>
          <circle
            cx={loser.x}
            cy={loser.y}
            r={DISC_RADIUS - 0.3}
            fill="var(--slate-2)"
            stroke={other}
            strokeWidth={0.6}
            strokeDasharray="1.4 0.8"
          />
          <text
            x={loser.x}
            y={loser.y}
            dy="0.35em"
            fill="var(--chalk)"
            fontSize={2}
            fontWeight={700}
          >
            {initials(lost)}
          </text>
        </g>
      )}
      {numbered.map((s, i) => {
        const p = discs[i]!;
        return (
          <g
            key={s.n}
            data-testid="moment-disc"
            data-step={s.n}
            opacity={opacityOf(s.n, current, false)}
            textAnchor="middle"
          >
            {s.actions.some((a) => a.kind === 'own_goal') && (
              <circle
                data-testid="moment-own-goal"
                cx={p.x}
                cy={p.y}
                r={DISC_RADIUS + 1}
                fill="none"
                stroke={SHOT_COLOR}
              />
            )}
            {current === s.n && (
              <circle
                cx={p.x}
                cy={p.y}
                r={DISC_RADIUS + 0.9}
                fill="none"
                stroke="var(--chalk)"
                strokeWidth={0.6}
              />
            )}
            <circle cx={p.x} cy={p.y} r={DISC_RADIUS} fill={SIDE_COLOR[stepSide(moment, s)]} />
            <text
              x={p.x}
              y={p.y}
              dy="0.35em"
              fill="var(--magnet-ink)"
              fontSize={2.4}
              fontWeight={700}
            >
              {initials(s.player)}
            </text>
          </g>
        );
      })}
      {placed.map(({ tag, spot }) => (
        <NameTag key={tag.key} tag={tag} box={spot} />
      ))}
      <Ball key={`${current}`} path={path} />
      {banner && (
        <motion.g
          data-testid="moment-goal"
          initial={travel ? { opacity: 0, scale: 0.4 } : false}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.35, ease: 'backOut' }}
          style={{ originX: 0.5, originY: 0.5 }}
        >
          <rect {...banner} rx={2} fill="var(--magnet-yellow)" />
          <text
            x={banner.x + banner.width / 2}
            y={banner.y + banner.height / 2}
            dy="0.35em"
            textAnchor="middle"
            fill="var(--magnet-yellow-ink)"
            fontSize={GOAL_FONT}
            fontWeight={900}
          >
            {word}
          </text>
        </motion.g>
      )}
    </>
  );
}

/** One move on the pitch, attacking to the right, or upwards when vertical. */
export function MomentPitch({
  moment,
  plan,
  current,
  expanded,
  travel,
  scored,
  label,
  orientation,
  className,
}: {
  moment: Moment;
  plan: readonly StepPlan[];
  /** The step shown; null draws the whole move. */
  current: number | null;
  /** Earlier steps of a long move get discs too; the first always has one. */
  expanded: boolean;
  /** Whether the ball and the lines move; false with reduced motion. */
  travel: boolean;
  scored: boolean;
  label: string;
  orientation: Orientation;
  className: string;
}) {
  return (
    <Pitch
      label={label}
      orientation={orientation}
      className={className}
      // The net is drawn past the goal line, in the room the wrapper leaves for it.
      svgClassName="overflow-visible rounded-ctl bg-slate-2"
    >
      <Move
        moment={moment}
        plan={plan}
        current={current}
        expanded={expanded}
        travel={travel}
        scored={scored}
      />
    </Pitch>
  );
}
