/**
 * Records the demo clip from the running app: the splash and Home's live pitch, one goal in the
 * replay, and the case study's question and reveal. 1920x1080, H.264, 20 to 30 seconds.
 *   node scripts/heavy.mjs -- node apps/web/scripts/record-clip.mjs --serve
 *     --serve             start the built API and web app on :3201/:3200; else :3000 or LIVE_URL
 *     --shot=home|goal|case   record one part only (no clip.mp4)
 *     --fps=60|30         frames a second; 60 unless the machine cannot hold it
 *     --out=<dir>         default <repo>/clips
 *     --sound             make the sound again for the last full recording, without recording
 * Needs ffmpeg with libx264 on PATH or in FFMPEG_PATH.
 *
 * Writes clip.mp4 with sound effects, clip-silent.mp4, one silent MP4 per shot, contact-sheet.png
 * and timing.json, which holds the cue sheet.
 *
 * Design position: every cut is taken from a signal the app itself gives (the splash event, the
 * counter going quiet, the goal flash, the reveal's state), never from a guessed delay, and a run
 * that misses one, stalls or shows a placeholder stops rather than leave a clip that looks fine
 * until someone watches it. Each page is played through once unrecorded first, because a first
 * run compiles its drawing and stalls. The clip shows real data, so it is written only where git
 * ignores it.
 */
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { OG_COLORS } from '../lib/og/theme.ts';
import {
  assertIgnored,
  assertLength,
  assertSmooth,
  CREDIT,
  findFfmpeg,
  FRAME,
  jpegSize,
  PAGE_HEIGHT,
  pageSize,
  sampleFrames,
  smoothness,
} from './lib/clip.mjs';
import { mix, placeCues, wav } from './lib/clip-sound.mjs';
import { withServers } from './lib/serve.mjs';

const webDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = resolve(webDir, '..', '..');
const require = createRequire(join(webDir, 'package.json'));
const { chromium } = require('@playwright/test');

const GOAL_PATH = '/matches/3754275/replay?from=2366&speed=5';
const CASE_PATH = '/case-studies/would-scoutlens-have-found-them';
/** Seconds. The splash, then what stays on screen around each signal. */
const SPLASH_S = 1.7;
const PITCH_SPEED = 1.5;
const PITCH_HOLD_S = 1;
const GOAL_BEFORE_S = 4.5;
const GOAL_AFTER_S = 2.5;
const QUESTION_S = 2.5;
const CLOSING_S = 2;
/** From the splash's own timeline (SplashOverlay.tsx), which ends 1.65 s after it starts. */
const SPLASH_CUES = [
  { at: 0.15, sound: 'chalk' },
  { at: 0.78, sound: 'magnet' },
  { at: 0.87, sound: 'magnet' },
  { at: 1.15, sound: 'whoosh' },
  { at: 1.65, sound: 'magnet' },
];
const SPLASH_LENGTH_S = 1.65;
/** The magnet spring (lib/motion.ts) first touches its place this long after a mark appears. */
const DROP_S = 0.13;

const { values: flags } = parseArgs({
  options: {
    serve: { type: 'boolean', default: false },
    shot: { type: 'string' },
    fps: { type: 'string', default: '60' },
    out: { type: 'string', default: join(root, 'clips') },
    sound: { type: 'boolean', default: false },
  },
});
const FPS = Number(flags.fps);
if (FPS !== 60 && FPS !== 30) throw new Error('--fps is 60 or 30.');
if (flags.serve && process.env.LIVE_URL)
  throw new Error('--serve starts its own servers: unset LIVE_URL, or drop --serve.');

/** Runs in the page before its own code: the dark theme, and a note of every signal and stall. */
function watch() {
  localStorage.setItem('scoutlens-theme', 'dark');
  const now = () => (performance.timeOrigin + performance.now()) / 1000;
  const seen = (window.__clip = { raf: [], placeholders: [], cues: [] });
  const cue = (sound) => seen.cues.push({ t: now(), sound });
  window.addEventListener('scoutlens:splash-done', () => (seen.splash = now()));
  // Kept cheap: this runs inside the page being filmed, and a forced layout there is a stall.
  new MutationObserver((records) => {
    for (const { type, attributeName, target, addedNodes } of records) {
      if (type === 'childList') {
        for (const node of addedNodes) {
          if (node.nodeType !== 1) continue;
          if (node.getAttribute('data-testid') === 'goal-moment') {
            seen.goal ??= now();
            cue('goal');
          } else if (node.tagName === 'path' && node.hasAttribute('pathLength')) {
            // The replay draws a new line each time the ball is struck.
            if (node.closest('[data-testid="live-pitch"]')) cue('kick');
          } else if (node.tagName === 'g' && node.parentNode?.id === 'marks') {
            // Home's marks: a shot is one circle, a goal has a second for its ring. The goals'
            // buttons are drawn again in a layer of their own, which is not counted.
            const marks = [...node.children];
            if (marks.length && marks.every((m) => m.tagName === 'circle'))
              cue(marks.length === 2 ? 'pluck' : 'tick');
          }
        }
      } else if (attributeName === 'data-reveal-state') {
        const state = target.getAttribute(attributeName);
        if (state) seen[`reveal_${state}`] ??= now();
      } else if (target.tagName.startsWith('NUMBER')) {
        // NumberFlow names itself with the figure it shows: Home's counter.
        seen.counter = now();
      }
    }
  }).observe(document, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['aria-label', 'data-reveal-state'],
  });
  setInterval(() => {
    for (const el of document.querySelectorAll('.sl-shimmer, [role="alert"]')) {
      if (!el.getClientRects().length) continue;
      const loading = el.classList.contains('sl-shimmer');
      if (!loading && !el.textContent.trim()) continue;
      const what = loading ? 'a loading placeholder' : `the message "${el.textContent}"`;
      seen.placeholders.push({ t: now(), what });
    }
  }, 200);
  const tick = () => {
    seen.raf.push(now());
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  // A still page paints nothing, which a recording cannot tell from a stall, and when one small
  // area animates Chrome's capture drops to it and then stops for 250 ms as the area changes. A
  // layer over the whole window, too faint to change a colour, keeps every frame coming.
  addEventListener('DOMContentLoaded', () => {
    const style = document.createElement('style');
    style.textContent = '@keyframes clip-beat{from{opacity:.001}to{opacity:.002}}';
    const beat = document.createElement('div');
    beat.setAttribute('aria-hidden', 'true');
    beat.style.cssText =
      'position:fixed;inset:0;background:#000;' +
      'pointer-events:none;z-index:2147483647;animation:clip-beat .5s linear infinite alternate';
    document.head.append(style);
    document.body.append(beat);
  });
}

/** Seconds on the page's clock, the one the captured frames are stamped with. */
const pageNow = (page) => page.evaluate(() => (performance.timeOrigin + performance.now()) / 1000);
const signals = (page) => page.evaluate(() => window.__clip);

/** Waits for a condition in the page; a signal that never comes is named, not guessed round. */
async function signal(page, what, condition, arg, timeout = 30_000) {
  try {
    await page.waitForFunction(condition, arg, { timeout, polling: 50 });
  } catch (error) {
    const why = error.message.split('\n')[0];
    throw new Error(`Missed signal: ${what} (${why}).`, { cause: error });
  }
}

async function screencast(context, page) {
  const cdp = await context.newCDPSession(page);
  const frames = [];
  cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
    frames.push({ t: metadata.timestamp, data: Buffer.from(data, 'base64') });
  });
  return {
    frames,
    start: () =>
      cdp.send('Page.startScreencast', {
        format: 'jpeg',
        quality: 92,
        // Wider than the picture, so a frame is never shrunk to fit.
        maxWidth: FRAME.width * 2,
        maxHeight: FRAME.height * 2,
      }),
    stop: () => cdp.send('Page.stopScreencast'),
  };
}

/** Home: the forced splash, then the live pitch until its counter has stopped. */
async function home(page, base, capture) {
  await capture.start();
  await page.goto(`${base}/?splash=1`, { waitUntil: 'commit' });
  await signal(page, 'the splash ending', () => window.__clip?.splash !== undefined);
  await signal(
    page,
    "Home's counter filling and then resting",
    (rest) => {
      const { counter, splash } = window.__clip;
      const now = (performance.timeOrigin + performance.now()) / 1000;
      return counter > splash && now - counter > rest;
    },
    PITCH_HOLD_S + 0.3,
  );
  await capture.stop();
  const { splash, counter } = await signals(page);
  const painted = await page.evaluate(() => {
    const [first] = performance.getEntriesByName('first-contentful-paint');
    return (performance.timeOrigin + (first?.startTime ?? 0)) / 1000;
  });
  const from = Math.max(splash - SPLASH_S, painted, capture.frames[0].t);
  // Only the film needs it: the cold warm-up paints late enough to fail this.
  if (!capture.warmUp && splash - from < 1.2)
    throw new Error('The splash was not captured from its start.');
  // Kane's season takes about 11.5 s; far less or far more means the counter was misread.
  const played = counter - splash;
  if (played < 4 || played > 16)
    throw new Error(`Home's counter rested after ${played.toFixed(1)} s, not about 11.5 s.`);
  const began = splash - SPLASH_LENGTH_S;
  return [
    {
      name: '1-splash',
      from,
      // Its last magnet lands on the cut, so the sound runs on into the next shot.
      to: splash,
      cues: SPLASH_CUES.map(({ at, sound }) => ({ t: Math.min(began + at, splash - 0.01), sound })),
    },
    { name: '2-live-pitch', from: splash, to: counter + PITCH_HOLD_S, speed: PITCH_SPEED },
  ];
}

/** The replay from just before Vardy's goal, with the scoreboard and whole pitch in frame. */
async function goal(page, base, capture) {
  await capture.start();
  await page.goto(base + GOAL_PATH, { waitUntil: 'commit' });
  await page.locator('[data-testid="scoreboard"]').waitFor();
  await page.locator('[data-testid="live-pitch"] svg').first().waitFor();
  // Scrolling only: the scoreboard goes just under the sticky header.
  const framed = await page.evaluate(() => {
    const header = document.querySelector('header').getBoundingClientRect().bottom;
    const top = document.querySelector('[data-testid="scoreboard"]').getBoundingClientRect().top;
    window.scrollTo({ top: window.scrollY + top - header - 4, behavior: 'instant' });
    return (performance.timeOrigin + performance.now()) / 1000;
  });
  const inFrame = () =>
    page.evaluate(() => {
      const box = (s) => document.querySelector(s).getBoundingClientRect();
      return (
        box('[data-testid="scoreboard"]').top >= box('header').bottom &&
        box('[data-testid="live-pitch"]').bottom <= window.innerHeight
      );
    });
  if (!(await inFrame())) throw new Error('The scoreboard and the whole pitch do not both fit.');
  await signal(page, 'the goal flash', () => window.__clip.goal !== undefined);
  const { goal: scored } = await signals(page);
  await signal(
    page,
    'the hold after the goal',
    (until) => (performance.timeOrigin + performance.now()) / 1000 > until,
    scored + GOAL_AFTER_S + 0.2,
  );
  await capture.stop();
  if (!(await inFrame())) throw new Error('The goal shot moved out of frame.');
  const score = await page.getByTestId('scoreline').first().textContent();
  if (!/1\D+0/.test(score ?? '')) throw new Error(`The score reads "${score}", not 1-0.`);
  // Not before the framing scroll has been painted.
  const from = Math.max(framed + 0.2, scored - GOAL_BEFORE_S);
  if (scored - from < 3.5) throw new Error('The goal came too soon after the shot was framed.');
  return [{ name: '3-goal', from, to: scored + GOAL_AFTER_S }];
}

/** The case study's question held still, then its reveal, scrolled to like a reader would. */
async function caseStudy(page, base, capture) {
  await page.goto(base + CASE_PATH);
  await page.waitForLoadState('networkidle');
  await signal(page, 'the reveal rewinding', () => window.__clip.reveal_waiting !== undefined);
  await page.evaluate(() => document.fonts.ready);
  const size = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  await capture.start();
  const held = (await pageNow(page)) + 0.3;
  await signal(
    page,
    'the held question',
    (until) => (performance.timeOrigin + performance.now()) / 1000 > until,
    held + QUESTION_S + 0.2,
  );
  await page.mouse.move(size.width - 2, size.height / 2);
  const stage = page.locator('#content [data-part="stage"]');
  const until = Date.now() + 40_000;
  for (;;) {
    const state = await stage.getAttribute('data-reveal-state');
    if (state === 'playing' || state === 'done') break;
    if (Date.now() > until) throw new Error('Missed signal: the reveal never started playing.');
    await page.mouse.wheel(0, 120);
    await page.waitForTimeout(60);
  }
  // The reveal says itself when each part moves. Both drawings run, so only one is read, and what
  // merely holds a part in place has no delay.
  const parts = await stage.evaluate((el) =>
    el
      .getAnimations({ subtree: true })
      .filter(({ effect }) => !effect.target.closest('svg[data-orientation="vertical"]'))
      .map(({ effect }) => ({
        part: effect.target.dataset.part,
        delay: effect.getTiming().delay / 1000,
        length: effect.getTiming().duration / 1000,
      }))
      .filter(({ delay }) => delay > 0),
  );
  await signal(page, 'the reveal finishing', () => window.__clip.reveal_done !== undefined);
  const { reveal_playing: playing, reveal_done: done } = await signals(page);
  await signal(
    page,
    'the hold on the closing line',
    (until) => (performance.timeOrigin + performance.now()) / 1000 > until,
    done + CLOSING_S + 0.2,
  );
  await capture.stop();
  const inFrame = await page.evaluate(() => {
    const bar = document.querySelector('header').getBoundingClientRect().bottom;
    return ['board', 'closing'].every((part) => {
      const box = document.querySelector(`#content [data-part="${part}"]`).getBoundingClientRect();
      return box.top >= bar - 1 && box.bottom <= window.innerHeight + 1;
    });
  });
  if (!inFrame) throw new Error('The final board and its closing line are not both in frame.');
  // A magnet lands as its trail finishes drawing; its gold ring would miss the players who fell short.
  const sounds = { sweep: ['switch', 'whoosh'], trail: ['magnet'], closing: ['close'] };
  return [
    {
      name: '4-question',
      from: held,
      to: held + QUESTION_S,
      cues: [{ t: held, sound: 'low' }],
    },
    {
      name: '5-reveal',
      from: playing,
      to: done + CLOSING_S,
      cues: parts.flatMap(({ part, delay, length }) =>
        (sounds[part] ?? []).map((sound) => ({
          t: playing + delay + (part === 'trail' ? length : 0),
          sound,
        })),
      ),
    },
  ];
}

/**
 * `scale` is how much larger than the page the video is; the replay needs a taller page, so it is
 * smaller there. Home's first screen stretches with the window, so at the picture's own height the
 * next heading is always sliced in half: it is laid out in a taller window, whose foot then falls
 * below the picture.
 */
const TAKES = [
  { name: 'home', scale: 1.2, height: 930, run: home },
  { name: 'goal', scale: 1.125, run: goal },
  { name: 'case', scale: 1.2, run: caseStudy },
];

/** One page of the take's visit. Without `record` it is only played through, to warm it up. */
async function visit(context, take, base, record) {
  const page = await context.newPage();
  try {
    const errors = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', (error) => errors.push(error.message));
    // A window's size includes browser chrome, so the page's own size is set directly; a scale of
    // zero leaves the device's (the launch flag's) in place.
    const cdp = await context.newCDPSession(page);
    const size = pageSize(take.scale);
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      ...size,
      height: take.height ?? size.height,
      deviceScaleFactor: 0,
      mobile: false,
    });
    const capture = record
      ? await screencast(context, page)
      : { warmUp: true, frames: [{ t: 0 }], start: async () => {}, stop: async () => {} };
    const shots = await take.run(page, base, capture);
    if (!record) return [];
    if (errors.length) throw new Error(`The page logged errors:\n${errors.join('\n')}`);
    const { raf, placeholders, cues } = await signals(page);
    let goals = 0;
    const heard = cues.map(({ t, sound }) => {
      if (sound === 'pluck') return { t: t + DROP_S, sound, step: goals++ };
      return { t: sound === 'tick' ? t + DROP_S : t, sound };
    });
    return shots.map((shot) => {
      const span = { fps: FPS, speed: 1, ...shot, cues: [...heard, ...(shot.cues ?? [])] };
      const shown = placeholders.find((p) => p.t >= shot.from && p.t <= shot.to);
      if (shown) throw new Error(`Shot "${shot.name}" showed ${shown.what}.`);
      const picked = sampleFrames(capture.frames, span);
      const measured = {
        capture: smoothness(
          capture.frames.map((f) => f.t),
          span,
        ),
        page: smoothness(raf, span),
      };
      const sizes = picked.map((f) => jpegSize(f.data));
      const short = sizes.find((s) => s.width < FRAME.width || s.height < PAGE_HEIGHT);
      if (short)
        throw new Error(`A frame is ${short.width}x${short.height}, too small for the video.`);
      return { ...span, take: take.name, picked, measured };
    });
  } finally {
    await page.close();
  }
}

async function record(take, base) {
  // The full Chromium, not the headless shell: the shell draws on the CPU, at under 20 frames a
  // second at this size.
  const browser = await chromium.launch({
    channel: 'chromium',
    args: [`--force-device-scale-factor=${take.scale}`, '--hide-scrollbars'],
  });
  try {
    const context = await browser.newContext({
      viewport: null,
      colorScheme: 'dark',
      reducedMotion: 'no-preference',
    });
    await context.addInitScript(watch);
    await visit(context, take, base, false);
    const shots = await visit(context, take, base, true);
    for (const { name, picked, measured } of shots) {
      const told = ({ missedShare, longestMs }) =>
        `${(missedShare * 100).toFixed(1)}% missed, longest stall ${longestMs} ms`;
      console.log(
        `${name}: ${(picked.length / FPS).toFixed(2)} s; captured ${told(measured.capture)}; ` +
          `page ${told(measured.page)}`,
      );
      assertSmooth(name, 'capture', measured.capture);
      assertSmooth(name, 'page', measured.page);
    }
    return shots;
  } finally {
    await browser.close();
  }
}

/** The strip under the page, drawn once by the browser, without and with the speed note. */
async function strips() {
  const base64 = (path) => readFileSync(join(webDir, path)).toString('base64');
  const font = base64('app/og-fonts/Archivo-SemiBold.ttf');
  const logo = base64('public/statsbomb-logo.png');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: FRAME.width, height: FRAME.strip },
    });
    const drawn = [];
    for (const note of ['', `${PITCH_SPEED}x speed`]) {
      await page.setContent(
        `<style>@font-face{font-family:Archivo;src:url(data:font/ttf;base64,${font})}` +
          `body{margin:0;box-sizing:border-box;height:${FRAME.strip}px;padding:0 40px;` +
          `display:flex;align-items:center;gap:20px;background:${OG_COLORS.night0};` +
          `border-top:2px solid ${OG_COLORS.line};color:${OG_COLORS.chalk};` +
          `font:30px Archivo}span:first-child{margin-right:auto}img{height:40px}</style>` +
          `<span>${note}</span><span>${CREDIT}</span>` +
          `<img alt="StatsBomb" src="data:image/png;base64,${logo}">`,
      );
      await page.evaluate(() =>
        Promise.all([document.fonts.ready, document.querySelector('img').decode()]),
      );
      drawn.push(await page.screenshot());
    }
    return { plain: drawn[0], faster: drawn[1] };
  } finally {
    await browser.close();
  }
}

async function encode(ffmpeg, shot, strip, file) {
  const stripFile = `${file}.strip.png`;
  writeFileSync(stripFile, strip);
  const child = spawn(
    ffmpeg,
    [
      ...['-y', '-v', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg'],
      ...['-i', '-', '-i', stripFile, '-filter_complex'],
      `[0:v]scale=in_range=full:out_range=full,format=rgb24,` +
        `crop=${FRAME.width}:${PAGE_HEIGHT}:0:0,setsar=1[page];` +
        `[1:v]format=rgb24,setsar=1[strip];[page][strip]vstack,` +
        `scale=out_color_matrix=bt709:out_range=tv,format=yuv420p`,
      ...['-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-r', String(FPS)],
      ...['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'],
      ...['-color_range', 'tv', '-movflags', '+faststart', file],
    ],
    { stdio: ['pipe', 'inherit', 'inherit'] },
  );
  try {
    const closed = once(child, 'close');
    child.stdin.on('error', () => {});
    for (const frame of shot.picked)
      if (!child.stdin.write(frame.data)) await Promise.race([once(child.stdin, 'drain'), closed]);
    child.stdin.end();
    const [code] = await closed;
    if (code !== 0) throw new Error(`ffmpeg failed on shot "${shot.name}".`);
  } finally {
    rmSync(stripFile, { force: true });
  }
}

function ffmpegRun(ffmpeg, args, what) {
  const result = spawnSync(ffmpeg, ['-y', '-v', 'error', ...args], { stdio: 'inherit' });
  if (result.status !== 0) throw new Error(`ffmpeg could not make ${what}.`);
}

/** Every sound the clip should have; one missing means a signal in the app has changed. */
const EXPECTED = 'chalk magnet whoosh tick pluck kick goal low switch close'.split(' ');

/** Puts the sound under clip-silent.mp4, whose picture is copied untouched, as clip.mp4. */
function addSound(ffmpeg, dir, cues, seconds) {
  const missing = EXPECTED.filter((sound) => !cues.some((cue) => cue.sound === sound));
  if (missing.length) throw new Error(`The recording gave no cue for: ${missing.join(', ')}.`);
  const track = join(dir, 'clip.wav');
  writeFileSync(track, wav(mix(cues, seconds)));
  try {
    ffmpegRun(
      ffmpeg,
      [
        ...['-i', join(dir, 'clip-silent.mp4'), '-i', track, '-map', '0:v', '-map', '1:a'],
        // Louder, to sit near other clips on the web, with the few peaks held back cleanly.
        ...['-af', 'volume=7dB,alimiter=limit=0.7:attack=2:release=60:level=disabled'],
        ...['-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k', '-ac', '2'],
        ...['-movflags', '+faststart', join(dir, 'clip.mp4')],
      ],
      'clip.mp4',
    );
  } finally {
    rmSync(track, { force: true });
  }
}

const takes = TAKES.filter((t) => !flags.shot || t.name === flags.shot);
if (!takes.length) throw new Error('--shot is home, goal or case.');

const outDir = resolve(flags.out);
const SHOT_FILES = ['1-splash', '2-live-pitch', '3-goal', '4-question', '5-reveal'];
const OUTPUTS = [
  'clip.mp4',
  'clip-silent.mp4',
  'clip.wav',
  'contact-sheet.png',
  'timing.json',
  'shots.txt',
  ...SHOT_FILES.flatMap((name) => [`shot-${name}.mp4`, `shot-${name}.mp4.strip.png`]),
];
assertIgnored(outDir, OUTPUTS);
const ffmpeg = findFfmpeg();
mkdirSync(outDir, { recursive: true });
// An earlier run's files must not pass for this one's.
if (!flags.shot && !flags.sound)
  for (const name of OUTPUTS) rmSync(join(outDir, name), { force: true });

async function run(base) {
  const strip = await strips();
  const shots = [];
  for (const take of takes) shots.push(...(await record(take, base)));
  const seconds = shots.reduce((sum, s) => sum + s.picked.length, 0) / FPS;
  if (!flags.shot) assertLength(seconds);

  for (const shot of shots)
    await encode(
      ffmpeg,
      shot,
      shot.speed === 1 ? strip.plain : strip.faster,
      join(outDir, `shot-${shot.name}.mp4`),
    );
  if (flags.shot) return console.log(`Wrote ${shots.length} shot(s) to ${outDir}`);

  const clip = join(outDir, 'clip-silent.mp4');
  const list = join(outDir, 'shots.txt');
  writeFileSync(list, shots.map((s) => `file 'shot-${s.name}.mp4'\n`).join(''));
  try {
    ffmpegRun(
      ffmpeg,
      ['-f', 'concat', '-i', list, '-c', 'copy', '-movflags', '+faststart', clip],
      'clip-silent.mp4',
    );
  } finally {
    rmSync(list, { force: true });
  }
  ffmpegRun(
    ffmpeg,
    [
      ...['-i', clip, '-vf', 'fps=1,scale=480:-2,tile=5x6:padding=6', '-frames:v', '1'],
      join(outDir, 'contact-sheet.png'),
    ],
    'the contact sheet',
  );
  let at = 0;
  const cues = [];
  const timing = shots.map((s) => {
    cues.push(...placeCues(s.cues, s, at));
    const length = s.picked.length / FPS;
    const entry = { shot: s.name, at_s: at, length_s: length, speed: s.speed, ...s.measured };
    at += length;
    return entry;
  });
  writeFileSync(
    join(outDir, 'timing.json'),
    JSON.stringify({ fps: FPS, length_s: seconds, shots: timing, cues }, null, 2),
  );
  addSound(ffmpeg, outDir, cues, seconds);
  console.log(`Wrote ${join(outDir, 'clip.mp4')} (${seconds.toFixed(1)} s at ${FPS} fps)`);
}

if (flags.sound) {
  const { cues, length_s } = JSON.parse(readFileSync(join(outDir, 'timing.json'), 'utf8'));
  if (!cues) throw new Error('timing.json has no cue sheet: record the clip once first.');
  addSound(ffmpeg, outDir, cues, length_s);
  console.log(`Wrote ${join(outDir, 'clip.mp4')} with its sound made again`);
} else if (flags.serve) await withServers(({ web }) => run(web));
else await run(process.env.LIVE_URL ?? 'http://localhost:3000');
