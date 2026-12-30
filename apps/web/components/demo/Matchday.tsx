'use client';

/**
 * The goal as it felt: a floodlit night behind the move's pitch, a scoreboard as television shows
 * it, and paper in Leicester's colours when the ball goes in. The pitch is the page's own, lifted
 * by an attribute and CSS. The score and the clock are read off the move's story.
 */
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { demoStrings as S } from '@/lib/strings-demo';
import { prefersReducedMotion } from './page-elements';

interface Board {
  home: string;
  away: string;
  side: 'home' | 'away';
  /** With the goal counted. */
  score: { home: number; away: number };
  /** The clock at the shot, in seconds, and how long the move took. */
  at: number;
  took: number;
}

const PAPER_MS = 2000;
const PIECES = 180;
/** Leicester City's blue and white. */
const COLOURS = ['#1d63c8', '#4d8ff5', '#ffffff'];
const TICK_MS = 100;

const clockOf = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/** Paper let fall from above the window, once. */
function Paper() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext('2d');
    if (!el || !ctx) return;
    const { innerWidth: width, innerHeight: height } = window;
    el.width = width;
    el.height = height;
    const pieces = Array.from({ length: PIECES }, (_, i) => ({
      x: Math.random() * width,
      y: -Math.random() * height * 0.5,
      fall: height * (0.45 + Math.random() * 0.45),
      sway: 10 + Math.random() * 30,
      turn: 4 + Math.random() * 8,
      phase: Math.random() * Math.PI * 2,
      colour: COLOURS[i % COLOURS.length]!,
    }));
    const start = performance.now();
    let frame = requestAnimationFrame(function draw(now) {
      const t = Math.max(0, now - start) / 1000;
      ctx.clearRect(0, 0, width, height);
      ctx.globalAlpha = Math.min(1, Math.max(0, PAPER_MS / 1000 - t) * 2.5);
      for (const p of pieces) {
        ctx.fillStyle = p.colour;
        // A turning piece shows its edge and its face by turns.
        const face = 9 * Math.abs(Math.cos(t * p.turn + p.phase)) + 1;
        ctx.fillRect(p.x + Math.sin(t * 3 + p.phase) * p.sway, p.y + p.fall * t, 7, face);
      }
      frame = requestAnimationFrame(draw);
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <canvas ref={canvas} data-testid="matchday-paper" aria-hidden="true" className="demo-paper" />
  );
}

export function Matchday({ story }: { story: HTMLElement }) {
  useLayoutEffect(() => {
    // The move stays in view for when it goes back, and its room is held while it is away.
    story.scrollIntoView?.({ block: 'start', behavior: 'instant' });
    story.style.minHeight = `${story.offsetHeight}px`;
    const root = document.documentElement;
    root.setAttribute('data-demo-matchday', '');
    return () => {
      root.removeAttribute('data-demo-matchday');
      story.style.minHeight = '';
    };
  }, [story]);

  const [board] = useState(() => {
    const value = story.getAttribute('data-demo-board');
    return value ? (JSON.parse(value) as Board) : null;
  });
  const [scored, setScored] = useState(() => story.hasAttribute('data-demo-goal'));
  const [clock, setClock] = useState(() =>
    scored ? board?.at : (board?.at ?? 0) - (board?.took ?? 0),
  );
  const [paper, setPaper] = useState(false);

  useEffect(() => {
    if (!board) return;
    const from = board.at - board.took;
    let shown = story.hasAttribute('data-demo-goal') ? board.at : from;
    let ticking: ReturnType<typeof setInterval> | undefined;
    let falling: ReturnType<typeof setTimeout> | undefined;
    const show = (seconds: number) => setClock((shown = seconds));
    const observer = new MutationObserver((records) => {
      for (const { attributeName } of records) {
        if (attributeName === 'data-demo-goal') {
          const goal = story.hasAttribute('data-demo-goal');
          setScored(goal);
          clearTimeout(falling);
          setPaper(goal && !prefersReducedMotion());
          if (goal) falling = setTimeout(() => setPaper(false), PAPER_MS);
          clearInterval(ticking);
          show(goal ? board.at : from);
          continue;
        }
        // The move runs: the clock goes with it, to reach the goal's time at the shot.
        clearInterval(ticking);
        const ms = Number(story.getAttribute('data-demo-playing'));
        if (!ms) continue;
        const begun = performance.now();
        const start = shown < board.at ? shown : from;
        show(start);
        ticking = setInterval(() => {
          const part = Math.min(1, (performance.now() - begun) / ms);
          show(start + (board.at - start) * part);
          if (part === 1) clearInterval(ticking);
        }, TICK_MS);
      }
    });
    observer.observe(story, { attributeFilter: ['data-demo-playing', 'data-demo-goal'] });
    return () => {
      observer.disconnect();
      clearInterval(ticking);
      clearTimeout(falling);
    };
  }, [story, board]);

  const goals = (side: Board['side']) =>
    board!.score[side] - (!scored && board!.side === side ? 1 : 0);

  return (
    <>
      <div aria-hidden="true" className="demo-stadium">
        {[0, 1].map((rig) => (
          <span key={rig} className="demo-lamps">
            {Array.from({ length: 8 }, (_, i) => (
              <span key={i} />
            ))}
          </span>
        ))}
      </div>
      {board && (
        <section
          aria-label={S.board.name}
          data-testid="matchday-board"
          data-goal={scored ? '' : undefined}
          className="demo-board"
        >
          <span>{board.home}</span>
          <span aria-hidden="true" className="demo-board-score num">
            {(['home', 'away'] as const).map((side) => (
              <Fragment key={side}>
                {side === 'away' && <i>-</i>}
                <span key={goals(side)} data-scored={board.side === side ? '' : undefined}>
                  {goals(side)}
                </span>
              </Fragment>
            ))}
          </span>
          <span>{board.away}</span>
          <span aria-hidden="true" className="demo-board-clock num">
            {clockOf(clock ?? board.at)}
          </span>
          {/* Said once, and again when it changes: the digits and the running clock are not. */}
          <p role="status" className="sr-only">
            {S.board.score(board.home, goals('home'), goals('away'), board.away)}
          </p>
        </section>
      )}
      {paper && <Paper />}
    </>
  );
}
