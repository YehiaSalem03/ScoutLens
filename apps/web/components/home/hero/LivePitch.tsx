'use client';

import NumberFlow from '@number-flow/react';
import { m, useInView } from 'motion/react';
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { onSplashDone } from '@/components/brand/splash';
import { ChalkPath } from '@/components/motion/ChalkPath';
import { GlassLoupe } from '@/components/motion/GlassLoupe';
import { toSvg, type Orientation } from '@/components/pitch/coords';
import type { PassPoint } from '@/components/pitch/parse';
import { shotRadius } from '@/components/pitch/ShotMap';
import { dur, ease, spring } from '@/lib/motion';
import { strings } from '@/lib/strings';
import { useFinePointer } from '@/lib/use-fine-pointer';
import { useReducedMotion } from '@/lib/use-reduced-motion';
import { GoalCard } from './GoalCard';
import type { HeroData, HeroShot } from './hero-data';
import { goalMouth, heroViewBox, pitchLinePaths } from './pitch-view';

const WIDE = '(min-width: 768px)';
const subscribeWide = (cb: () => void) => {
  const mq = window.matchMedia(WIDE);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
};
const readWide = () => window.matchMedia(WIDE).matches;

/** Seconds into the playback: passes begin, then shots. The lines draw from zero. */
const PASS_AT = 0.6;
const SHOT_AT = 1.5;
/** Most seconds between two marks; a short list is not stretched past this. */
const STEP_CAP = 0.25;
const SHOT_WINDOW = 10;
const PASS_WINDOW = 8;
const PREVIEW_MS = 1000;
const IDLE_PULSE_MS = 4500;
const GOAL_COLOR = 'var(--magnet-yellow)';

const FIT: Record<Orientation, string> = {
  horizontal: 'xMaxYMid meet',
  vertical: 'xMidYMid meet',
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * How many passes and shots have landed `seconds` into the playback. The marks mount as they
 * land (so each plays its own entrance) and the counter reads the same number, which is why it
 * can only end on the totals of the rows that are drawn.
 */
function usePlayback(shots: number, passes: number, run: boolean, instant: boolean) {
  const [landed, setLanded] = useState(() => ({
    shots: instant ? shots : 0,
    passes: instant ? passes : 0,
  }));
  useEffect(() => {
    if (instant) {
      setLanded({ shots, passes });
      return;
    }
    if (!run) return;
    const shotStep = Math.min(STEP_CAP, SHOT_WINDOW / Math.max(shots, 1));
    const passStep = Math.min(STEP_CAP, PASS_WINDOW / Math.max(passes, 1));
    const t0 = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const t = (now - t0) / 1000;
      const s = clamp(Math.floor((t - SHOT_AT) / shotStep) + 1, 0, shots);
      const p = clamp(Math.floor((t - PASS_AT) / passStep) + 1, 0, passes);
      setLanded((prev) => (prev.shots === s && prev.passes === p ? prev : { shots: s, passes: p }));
      if (s < shots || p < passes) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [shots, passes, run, instant]);
  return landed;
}

const markStyle = { transformBox: 'fill-box', transformOrigin: 'center' } as const;

const PassMark = memo(function PassMark({
  pass,
  orientation,
  instant,
}: {
  pass: PassPoint;
  orientation: Orientation;
  instant: boolean;
}) {
  const a = toSvg(pass.x, pass.y, orientation);
  const b = toSvg(pass.endX, pass.endY, orientation);
  return (
    <g>
      <m.path
        d={`M${a.x} ${a.y}L${b.x} ${b.y}`}
        fill="none"
        stroke="var(--chalk-2)"
        strokeWidth={0.35}
        strokeLinecap="round"
        strokeOpacity={0.55}
        initial={instant ? false : { pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.5, ease: ease.out }}
      />
      <m.circle
        cx={b.x}
        cy={b.y}
        r={0.6}
        fill="var(--chalk)"
        initial={instant ? false : { opacity: 0 }}
        animate={{ opacity: instant ? 0.5 : [0, 1, 0.5] }}
        transition={{ duration: 0.7, times: [0, 0.65, 1] }}
      />
    </g>
  );
});

const ShotMark = memo(function ShotMark({
  shot,
  index,
  orientation,
  instant,
  onHover,
  onPin,
}: {
  shot: HeroShot;
  index: number;
  orientation: Orientation;
  instant: boolean;
  onHover: (i: number | null) => void;
  onPin: (i: number) => void;
}) {
  const p = toSvg(shot.x, shot.y, orientation);
  const goal = shot.card.isGoal;
  const r = shotRadius(shot.xg);
  return (
    <g>
      <m.circle
        cx={p.x}
        cy={p.y}
        r={r}
        fill={goal ? GOAL_COLOR : 'var(--magnet-red)'}
        stroke={goal ? 'var(--chalk)' : 'none'}
        strokeWidth={0.3}
        style={markStyle}
        initial={instant ? false : { opacity: 0, y: -5, scale: 1.3 }}
        animate={{ opacity: goal ? 1 : 0.7, y: 0, scale: 1 }}
        transition={spring.magnet}
        // Goals take their pointer events from the focusable layer above; other shots are hover-only.
        {...(goal
          ? {}
          : {
              'data-hero-mark': '',
              onPointerEnter: () => onHover(index),
              onPointerLeave: () => onHover(null),
              onClick: () => onPin(index),
            })}
      />
      {goal && !instant && (
        <m.circle
          aria-hidden="true"
          cx={p.x}
          cy={p.y}
          r={r + 0.3}
          fill="none"
          stroke={GOAL_COLOR}
          strokeWidth={0.5}
          style={markStyle}
          initial={{ opacity: 0.9, scale: 1 }}
          animate={{ opacity: 0, scale: 1.8 }}
          transition={{ duration: dur.hero, ease: ease.out, delay: 0.15 }}
        />
      )}
    </g>
  );
});

/** The one-second preview of a goal: the ball runs from the shot into the net, the net shakes, a yellow flash. */
function GoalPreview({ shot, orientation }: { shot: HeroShot; orientation: Orientation }) {
  const a = toSvg(shot.x, shot.y, orientation);
  const { centre, net } = goalMouth(orientation);
  const shake =
    orientation === 'horizontal' ? { x: [0, 0, 1, -0.8, 0] } : { y: [0, 0, -1, 0.8, 0] };
  return (
    <g aria-hidden="true" pointerEvents="none">
      <m.circle
        cx={a.x}
        cy={a.y}
        r={0.9}
        fill="var(--chalk)"
        initial={{ x: 0, y: 0, opacity: 1 }}
        animate={{ x: centre.x - a.x, y: centre.y - a.y, opacity: [1, 1, 0] }}
        transition={{ duration: 0.65, ease: ease.out, times: [0, 0.85, 1] }}
      />
      <m.rect
        {...net}
        fill={GOAL_COLOR}
        initial={{ opacity: 0 }}
        animate={{ opacity: [0, 0, 0.9, 0.4, 0], ...shake }}
        transition={{ duration: PREVIEW_MS / 1000, times: [0, 0.55, 0.65, 0.8, 1] }}
      />
      <m.circle
        cx={centre.x}
        cy={centre.y}
        r={3}
        fill={GOAL_COLOR}
        style={markStyle}
        initial={{ opacity: 0, scale: 0.4 }}
        animate={{ opacity: [0, 0, 0.7, 0], scale: [0.4, 0.4, 1.6, 2.2] }}
        transition={{ duration: PREVIEW_MS / 1000, times: [0, 0.55, 0.7, 1] }}
      />
    </g>
  );
}

interface Open {
  idx: number;
  pinned: boolean;
}

/**
 * The hero's live pitch: one player's season drawn from his own rows. Playback starts once the
 * opening splash is over and the browser is idle: the lines chalk in, the progressive passes
 * run as comets, then the shots drop in minute order, each goal with a yellow ring, while a
 * counter ticks up to the totals of the rows that are drawn. Everything then rests at its exact
 * coordinates. With reduced motion every mark is there at once and nothing moves.
 *
 * The base `svg` is the picture (`role="img"` with the summary). The goals are real buttons in a
 * second, transparent `svg` laid over it on the same viewBox, so nothing focusable sits inside
 * an image; hover, focus or tap on a goal opens its `GoalCard`.
 */
export function LivePitch({ hero, playerName }: { hero: HeroData; playerName: string }) {
  const reduced = useReducedMotion();
  const fine = useFinePointer();
  const wide = useSyncExternalStore(subscribeWide, readWide, () => true);
  const orientation: Orientation = wide ? 'horizontal' : 'vertical';
  const root = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const goalRefs = useRef(new Map<number, SVGGElement>());
  const inView = useInView(root);

  const [started, setStarted] = useState(reduced);
  useEffect(() => {
    if (reduced) {
      setStarted(true);
      return;
    }
    let idle: number | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const off = onSplashDone(() => {
      if ('requestIdleCallback' in window) {
        idle = window.requestIdleCallback(() => setStarted(true), { timeout: 500 });
      } else {
        timer = setTimeout(() => setStarted(true), 50);
      }
    });
    return () => {
      off();
      if (idle !== undefined) window.cancelIdleCallback(idle);
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [reduced]);

  const landed = usePlayback(hero.shots.length, hero.passes.length, started, reduced);
  const done = landed.shots === hero.shots.length && landed.passes === hero.passes.length;

  // The counter: running sums over the rows already landed, in the order the totals are summed.
  const running = useMemo(() => {
    const goals: number[] = [0];
    const npxg: number[] = [0];
    for (const s of hero.shots) {
      goals.push((goals.at(-1) ?? 0) + (s.card.isGoal ? 1 : 0));
      npxg.push((npxg.at(-1) ?? 0) + (s.xg ?? 0));
    }
    return { goals, npxg };
  }, [hero.shots]);

  // Which goal card is open, and what its preview has played.
  const [open, setOpen] = useState<Open | null>(null);
  const [preview, setPreview] = useState<{ idx: number; n: number } | null>(null);
  const [previewed, setPreviewed] = useState<readonly number[]>([]);
  const [pulse, setPulse] = useState<{ idx: number; n: number } | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const focusCard = useRef(false);

  const keep = useCallback(() => clearTimeout(closeTimer.current), []);
  const later = useCallback(() => {
    clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setOpen((o) => (o && !o.pinned ? null : o)), 160);
  }, []);
  const show = useCallback(
    (idx: number) => {
      keep();
      setOpen((o) => (o?.idx === idx ? o : { idx, pinned: false }));
    },
    [keep],
  );
  const hover = useCallback(
    (idx: number | null) => (idx === null ? later() : show(idx)),
    [later, show],
  );
  const pin = useCallback(
    (idx: number) => {
      keep();
      setOpen({ idx, pinned: true });
    },
    [keep],
  );
  useEffect(() => () => clearTimeout(closeTimer.current), []);

  // Escape closes; a press anywhere outside the marks and the card closes a pinned card.
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const was = open.idx;
      setOpen(null);
      goalRefs.current.get(was)?.focus();
    };
    const press = (e: PointerEvent) => {
      if (!(e.target instanceof Element) || e.target.closest('[data-hero-mark]')) return;
      setOpen(null);
    };
    document.addEventListener('keydown', key);
    document.addEventListener('pointerdown', press);
    return () => {
      document.removeEventListener('keydown', key);
      document.removeEventListener('pointerdown', press);
    };
  }, [open]);

  // Anchor the card to the shot's real position on screen, flipped and clamped inside the pitch box.
  useLayoutEffect(() => {
    const shot = open ? hero.shots[open.idx] : undefined;
    const box = root.current;
    const node = card.current;
    const ctm = svg.current?.getScreenCTM();
    if (!shot || !box || !node || !ctm) {
      setPos(null);
      return;
    }
    const p = toSvg(shot.x, shot.y, orientation);
    const at = new DOMPoint(p.x, p.y).matrixTransform(ctm);
    const rect = box.getBoundingClientRect();
    const x = at.x - rect.left;
    const y = at.y - rect.top;
    const w = node.offsetWidth;
    const h = node.offsetHeight;
    const below = y + 20 + h + 8 <= rect.height;
    setPos({
      left: clamp(x - w / 2, 8, Math.max(8, rect.width - w - 8)),
      top: clamp(below ? y + 20 : y - 20 - h, 8, Math.max(8, rect.height - h - 8)),
    });
  }, [open, hero.shots, orientation]);

  useEffect(() => {
    if (open?.pinned && focusCard.current) {
      focusCard.current = false;
      card.current?.querySelector('button')?.focus();
    }
  }, [open]);

  const watch = useCallback(
    (idx: number) => {
      if (reduced) {
        setPreviewed((p) => (p.includes(idx) ? p : [...p, idx]));
        return;
      }
      setPreview((p) => ({ idx, n: (p?.n ?? 0) + 1 }));
      setTimeout(() => setPreviewed((p) => (p.includes(idx) ? p : [...p, idx])), PREVIEW_MS);
    },
    [reduced],
  );

  // The idle loop: now and then one goal pulses again. Off-screen, in a hidden tab, or with
  // reduced motion it does not run.
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const sync = () => setVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, []);
  const goalIdx = useMemo(
    () => hero.shots.flatMap((s, i) => (s.card.isGoal ? [i] : [])),
    [hero.shots],
  );
  const idling = done && inView && visible && !reduced && goalIdx.length > 0;
  useEffect(() => {
    if (!idling) return;
    const id = setInterval(() => {
      const idx = goalIdx[Math.floor(Math.random() * goalIdx.length)] ?? 0;
      setPulse((p) => ({ idx, n: (p?.n ?? 0) + 1 }));
    }, IDLE_PULSE_MS);
    return () => clearInterval(id);
  }, [idling, goalIdx]);

  const viewBox = heroViewBox(orientation);
  const C = strings.home.hero;
  const openShot = open ? hero.shots[open.idx] : undefined;
  const goalHit = fine ? 2.4 : 4.7;
  const pulsed = pulse ? hero.shots[pulse.idx] : undefined;
  const pulsedAt = pulsed ? toSvg(pulsed.x, pulsed.y, orientation) : null;

  return (
    <div ref={root} className="absolute inset-0">
      <svg
        ref={svg}
        role="img"
        aria-label={hero.label}
        viewBox={viewBox}
        preserveAspectRatio={FIT[orientation]}
        className="absolute inset-0 h-full w-full"
      >
        {started &&
          pitchLinePaths(orientation).map((d, i) => (
            <ChalkPath
              key={`${orientation}-${i}`}
              d={d}
              stroke="var(--chalk)"
              strokeWidth={0.4}
              strokeOpacity={0.85}
              delay={i * 0.04}
            />
          ))}
        <g id="marks">
          {hero.passes.slice(0, landed.passes).map((p) => (
            <PassMark
              key={`${orientation}-${p.id}`}
              pass={p}
              orientation={orientation}
              instant={reduced}
            />
          ))}
          {hero.shots.slice(0, landed.shots).map((s, i) => (
            <ShotMark
              key={`${orientation}-${s.id}`}
              shot={s}
              index={i}
              orientation={orientation}
              instant={reduced}
              onHover={hover}
              onPin={pin}
            />
          ))}
          {pulsed && pulsedAt && pulse && (
            <m.circle
              key={pulse.n}
              aria-hidden="true"
              cx={pulsedAt.x}
              cy={pulsedAt.y}
              r={shotRadius(pulsed.xg) + 0.3}
              fill="none"
              stroke={GOAL_COLOR}
              strokeWidth={0.5}
              style={markStyle}
              initial={{ opacity: 0.9, scale: 1 }}
              animate={{ opacity: 0, scale: 1.8 }}
              transition={{ duration: dur.hero, ease: ease.out }}
            />
          )}
        </g>
        {preview && hero.shots[preview.idx] && (
          <GoalPreview key={preview.n} shot={hero.shots[preview.idx]!} orientation={orientation} />
        )}
        <GlassLoupe />
      </svg>

      <svg
        role="group"
        aria-label={C.goalsLayer}
        viewBox={viewBox}
        preserveAspectRatio={FIT[orientation]}
        className="pointer-events-none absolute inset-0 h-full w-full"
      >
        {hero.shots.slice(0, landed.shots).map((s, i) => {
          if (!s.card.isGoal) return null;
          const p = toSvg(s.x, s.y, orientation);
          const r = shotRadius(s.xg);
          return (
            <g
              key={`${orientation}-${s.id}`}
              ref={(el) => {
                if (el) goalRefs.current.set(i, el);
                else goalRefs.current.delete(i);
              }}
              role="button"
              tabIndex={0}
              aria-label={strings.home.hero.card.goalLabel(
                s.card.minute,
                s.card.xg,
                s.card.replayHref !== null,
              )}
              aria-expanded={open?.idx === i}
              data-hero-mark=""
              data-testid="hero-goal"
              className="hero-goal pointer-events-auto"
              onPointerEnter={() => show(i)}
              onPointerLeave={later}
              onFocus={() => show(i)}
              onBlur={later}
              onClick={() => pin(i)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' && e.key !== ' ') return;
                e.preventDefault();
                focusCard.current = true;
                pin(i);
              }}
            >
              <circle cx={p.x} cy={p.y} r={Math.max(r + 0.6, goalHit)} fill="transparent" />
              <circle
                className="hero-goal-ring"
                cx={p.x}
                cy={p.y}
                r={r + 1.1}
                fill="none"
                stroke="var(--chalk)"
                strokeWidth={0.5}
              />
            </g>
          );
        })}
      </svg>

      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-3 left-3 space-y-0.5 rounded-ctl bg-slate/80 px-3 py-2 md:bottom-auto md:left-auto md:right-6 md:top-6 md:text-right"
      >
        <p className="text-sm text-chalk-2">{C.caption(playerName)}</p>
        <p className="num text-base">
          <span className="text-chalk-2">{C.counter.goals} </span>
          <NumberFlow
            aria-label={String(running.goals[landed.shots] ?? 0)}
            value={running.goals[landed.shots] ?? 0}
            locales="en-US"
            className="font-semibold"
          />
          <span className="text-chalk-2"> · {C.counter.npxg} </span>
          <NumberFlow
            aria-label={(running.npxg[landed.shots] ?? 0).toFixed(1)}
            value={running.npxg[landed.shots] ?? 0}
            locales="en-US"
            format={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }}
            className="font-semibold"
          />
        </p>
      </div>

      {open && openShot && (
        <GoalCard
          ref={card}
          card={openShot.card}
          previewed={previewed.includes(open.idx)}
          onWatch={() => watch(open.idx)}
          style={{
            left: pos?.left ?? 0,
            top: pos?.top ?? 0,
            visibility: pos ? 'visible' : 'hidden',
          }}
          onPointerEnter={keep}
          onPointerLeave={later}
          onFocus={keep}
          onBlur={later}
        />
      )}
    </div>
  );
}
