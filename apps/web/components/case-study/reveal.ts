/**
 * Plays the reveal on the server-drawn board with the Web Animations API. Loaded on demand by
 * RevealLoader, so it costs the first load nothing.
 *
 * The stage carries `data-reveal-state`:
 *   finished  the server's drawing, never rewound
 *   waiting   rewound while off screen: covered second half, no magnets
 *   dropping  magnets arriving on their starting places as the cards pass
 *   playing   the crossing
 *   done      every animation cancelled; the DOM is the server's again
 *
 * To record or screenshot a moment, dispatch `new CustomEvent('case-study:seek', { detail: ms })`
 * on the stage: the reveal is built if need be, paused and held at `ms`.
 *
 * Design position: nothing here writes a style or moves an element. Every change is a WAAPI
 * animation that `cancel()` removes; the running date is the one text it rewrites and restores.
 * The rewind happens only while the board is wholly below the viewport, so it is never seen.
 */
import type { Orientation } from '@/components/pitch/coords';
import { dayLabel } from './format';
import { PINNED_QUERY, WIDE_QUERY } from './RevealLoader';
import {
  dropSteps,
  PAGE_PARTS,
  revealSteps,
  waitingSteps,
  type Part,
  type RevealData,
  type Step,
} from './reveal-timeline';

export type RevealState = 'finished' | 'waiting' | 'dropping' | 'playing' | 'done';

/** The top bar's height; the pinned board sits under it. */
const BAR = 56;
const ORIENTATIONS: readonly Orientation[] = ['horizontal', 'vertical'];

/** `linear()` easing is newer than the Web Animations API; an older browser gets a plain ease. */
const springs =
  typeof CSS !== 'undefined' && !!CSS.supports?.('animation-timing-function', 'linear(0, 1)');
const safe = (easing: unknown) =>
  typeof easing === 'string' && easing.startsWith('linear(') && !springs ? 'ease-out' : easing;

export function startReveal(stage: HTMLElement, data: RevealData): () => void {
  const board = stage.querySelector<HTMLElement>('[data-part="board"]')!;
  const drawings = ORIENTATIONS.map((o) => ({
    data: data.boards[o],
    root: stage.querySelector<SVGElement>(`svg[data-orientation="${o}"]`)!,
  }));
  const date = board.querySelector<HTMLElement>('span[data-part="date"]');
  const endDate = date?.textContent ?? '';
  const replayButton = board.querySelector('[data-part="replay"]');
  const wide = window.matchMedia(WIDE_QUERY);
  const pinned = window.matchMedia(PINNED_QUERY);
  const printing = window.matchMedia('print');

  let state: RevealState = 'finished';
  let held: Animation[] = [];
  let playing: Animation[] = [];
  const dropped = new Map<string, Animation[]>();
  let clock: Animation | null = null;
  let dates = { from: 0, to: 0 };
  /** Stopped on one moment by a seek. */
  let sought = false;
  let paused: Animation[] = [];
  let frame = 0;
  let tick = 0;

  const to = (next: RevealState) => {
    state = next;
    stage.dataset.revealState = next;
  };

  const write = (text: string) => {
    const node = date?.firstChild;
    if (node && node.nodeValue !== text) node.nodeValue = text;
  };

  function animate(root: Element, step: Step): Animation | null {
    const player = step.player ? `[data-player="${step.player}"]` : '';
    const el = root.querySelector(`[data-part="${step.part}"]${player}`);
    if (!el) return null;
    const animation = el.animate(
      step.keyframes.map((k) => (k.easing ? { ...k, easing: safe(k.easing) as string } : k)),
      { delay: step.delay, duration: step.duration, easing: step.easing, fill: 'both' },
    );
    animation.pause();
    return animation;
  }

  /** Each drawing takes its own steps; the parts outside the drawings are taken once. */
  function build(
    stepsFor: (i: number) => Step[],
    skip: readonly Part[] = [],
  ): { all: Animation[]; date: Animation | null } {
    let clockOf: Animation | null = null;
    const all = drawings.flatMap(({ root }, i) =>
      stepsFor(i)
        .filter((s) => !skip.includes(s.part))
        .flatMap((step) => {
          const outside = PAGE_PARTS.includes(step.part);
          if (outside && i > 0) return [];
          const animation = animate(outside ? board : root, step);
          if (step.part === 'date') clockOf = animation;
          return animation ? [animation] : [];
        }),
    );
    return { all, date: clockOf };
  }

  function cancel() {
    cancelAnimationFrame(tick);
    for (const a of [...held, ...playing, ...[...dropped.values()].flat()]) {
      a.onfinish = null;
      a.cancel();
    }
    held = [];
    playing = [];
    paused = [];
    dropped.clear();
    clock = null;
    sought = false;
    write(endDate);
  }

  function finish() {
    cancel();
    to('done');
  }

  function rewind(skip: readonly Part[] = []) {
    held = build((i) => waitingSteps(drawings[i]!.data), skip).all;
    write(dayLabel(data.freeze));
    to('waiting');
  }

  /** One player's magnet in both drawings; already dropped ones are left alone. */
  function drop(key: string, at: 'play' | 'end') {
    let animations = dropped.get(key);
    if (!animations) {
      animations = build((i) =>
        drawings[i]!.data.movers.filter((m) => m.key === key).flatMap(dropSteps),
      ).all;
      dropped.set(key, animations);
      if (at === 'play') for (const a of animations) a.play();
    }
    if (at === 'end') for (const a of animations) a.finish();
  }

  const keys = data.boards.horizontal.movers.map((m) => m.key);

  function showDate() {
    const t = Number(clock?.currentTime ?? 0);
    const share = Math.max(0, Math.min(1, (t - dates.from) / (dates.to - dates.from)));
    const start = Date.parse(data.freeze);
    const day = start + share * (Date.parse(data.last) - start);
    write(share >= 1 ? endDate : dayLabel(new Date(day).toISOString().slice(0, 10)));
  }

  function run() {
    showDate();
    if (state === 'playing' && !sought) tick = requestAnimationFrame(run);
  }

  /** Lays the crossing over the dropped magnets, paused at its start. */
  function prepare(skip: readonly Part[] = []) {
    for (const key of keys) drop(key, 'end');
    const reveals = drawings.map((d) => revealSteps(d.data));
    const built = build((i) => reveals[i]!.steps, skip);
    playing = built.all;
    clock = built.date;
    dates = reveals[0]!.dates;
    to('playing');
  }

  function play(skip: readonly Part[] = []) {
    prepare(skip);
    if (clock) clock.onfinish = finish;
    for (const a of playing) a.play();
    if (document.hidden) hide();
    run();
  }

  /** "Play again": from the start, whatever state the board is in. The button itself stays. */
  function replay() {
    cancel();
    rewind(['replay']);
    play(['replay']);
  }

  function seek(event: Event) {
    const at = Number((event as CustomEvent<number>).detail);
    if (!Number.isFinite(at)) return;
    if (state !== 'playing') {
      cancel();
      rewind();
      prepare();
    }
    sought = true;
    cancelAnimationFrame(tick);
    for (const a of playing) {
      a.pause();
      a.currentTime = at;
    }
    showDate();
  }

  /** Where a magnet will land on the screen: it waits there, unseen, on its starting place. */
  function landingTop(key: string): number | undefined {
    for (const { root } of drawings) {
      const spot = root.querySelector(`[data-part="magnet"][data-player="${key}"]`);
      const rect = spot?.getBoundingClientRect();
      if (rect && rect.height > 0) return rect.top;
    }
    return undefined;
  }

  function check() {
    frame = 0;
    if (state === 'done') return;
    // Scrolled or jumped past: nothing is left to see, so it is simply finished.
    if (stage.getBoundingClientRect().bottom <= BAR) return finish();
    const height = window.innerHeight;
    if (state === 'finished') {
      const below = board.getBoundingClientRect().top >= height;
      if (below && !document.documentElement.classList.contains('no-motion')) rewind();
      return;
    }
    if (state === 'playing') return;
    const rect = board.getBoundingClientRect();
    const middle = rect.top + rect.height / 2;
    const cards = [...stage.querySelectorAll<HTMLElement>('[data-part="card"]')];
    for (const card of cards) {
      const key = card.dataset.player!;
      if (dropped.has(key)) continue;
      const box = (card.firstElementChild ?? card).getBoundingClientRect();
      const passed = wide.matches
        ? box.top + box.height / 2 < height * 0.65
        : box.bottom < Math.min(middle, landingTop(key) ?? middle);
      if (passed) {
        drop(key, 'play');
        to('dropping');
      }
    }
    const last = cards.at(-1);
    if (!last) return;
    // The top third, and off the board's own labels too: the running date is part of the show.
    const labels = board.firstElementChild?.getBoundingClientRect().top ?? height / 3;
    const clear = Math.min(height / 3, Math.max(labels, BAR));
    if ((last.firstElementChild ?? last).getBoundingClientRect().bottom < clear) play();
  }

  const schedule = () => {
    frame ||= requestAnimationFrame(check);
  };

  function hide() {
    paused = [...playing, ...[...dropped.values()].flat()].filter((a) => a.playState === 'running');
    for (const a of paused) a.pause();
  }

  const visibility = () => {
    if (document.hidden) return hide();
    for (const a of paused) a.play();
    paused = [];
    if (state === 'playing' && !sought) run();
  };
  const unpinned = () => {
    if (!pinned.matches) finish();
  };

  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  window.addEventListener('beforeprint', finish);
  document.addEventListener('visibilitychange', visibility);
  wide.addEventListener('change', finish);
  printing.addEventListener('change', finish);
  pinned.addEventListener('change', unpinned);
  stage.addEventListener('case-study:seek', seek);
  replayButton?.addEventListener('click', replay);
  to('finished');
  check();

  return () => {
    window.removeEventListener('scroll', schedule);
    window.removeEventListener('resize', schedule);
    window.removeEventListener('beforeprint', finish);
    document.removeEventListener('visibilitychange', visibility);
    wide.removeEventListener('change', finish);
    printing.removeEventListener('change', finish);
    pinned.removeEventListener('change', unpinned);
    stage.removeEventListener('case-study:seek', seek);
    replayButton?.removeEventListener('click', replay);
    cancelAnimationFrame(frame);
    cancel();
    delete stage.dataset.revealState;
  };
}
