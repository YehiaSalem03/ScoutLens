/**
 * The arithmetic and the checks behind record-clip.mjs: the picture's sizes, which captured frame
 * goes into which video frame, how smooth a shot was, and where the clip may be written.
 *
 * Design position: nothing here opens a browser or encodes anything, so every rule that can stop
 * a recording is tested without one. The clip shows real data, so the folder rule asks git itself
 * and takes no answer but "ignored".
 */
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { isInside, worktrees } from '../../../../scripts/lib/repo.mjs';

/** The finished picture: the page on top, the credit strip under it. */
export const FRAME = { width: 1920, height: 1080, strip: 64 };
export const PAGE_HEIGHT = FRAME.height - FRAME.strip;
export const LENGTH_S = { min: 20, max: 30 };
/**
 * What one shot may lose, measured in video time, before the recording is refused. The page is
 * allowed more than the capture: it hydrates while the splash plays, on any visit.
 */
export const SMOOTH = {
  capture: { missedShare: 0.1, longestMs: 100 },
  page: { missedShare: 0.2, longestMs: 150 },
};
/** The same words as `footer.attribution` in lib/strings.ts, which plain Node cannot import. */
export const CREDIT = 'Data provided by StatsBomb';

/**
 * The browser window that records one page: laid out `scale` times smaller than the video, so text
 * stays readable. Rounded up, so the picture is never short; the spare pixel is cropped off.
 */
export function pageSize(scale) {
  return { width: Math.round(FRAME.width / scale), height: Math.ceil(PAGE_HEIGHT / scale) };
}

/** Width and height from a JPEG's frame header. */
export function jpegSize(data) {
  for (let at = 2; at + 8 < data.length; at += 2 + data.readUInt16BE(at + 2)) {
    const marker = data[at + 1];
    if (marker >= 0xc0 && marker <= 0xc3)
      return { width: data.readUInt16BE(at + 7), height: data.readUInt16BE(at + 5) };
  }
  throw new Error('A captured frame is not a readable JPEG.');
}

/**
 * The captured frame shown at each video frame: the newest one painted by then. `from` and `to`
 * are capture times in seconds; `speed` above 1 plays that stretch faster.
 */
export function sampleFrames(frames, { from, to, fps, speed = 1 }) {
  if (!(to > from)) throw new Error('A shot ends before it starts: a signal came out of order.');
  if (!frames.length || frames[0].t > from)
    throw new Error('The recording started after the shot did.');
  const count = Math.round(((to - from) / speed) * fps);
  const picked = [];
  let at = 0;
  for (let i = 0; i < count; i++) {
    const time = from + (i * speed) / fps;
    while (at + 1 < frames.length && frames[at + 1].t <= time) at++;
    picked.push(frames[at]);
  }
  return picked;
}

/** Frames missing and the longest stall between `from` and `to`, as the viewer will see them. */
export function smoothness(times, { from, to, fps, speed = 1 }) {
  const inside = [from, ...times.filter((t) => t > from && t < to), to];
  let missed = 0;
  let longest = 0;
  for (let i = 1; i < inside.length; i++) {
    const gap = (inside[i] - inside[i - 1]) / speed;
    longest = Math.max(longest, gap);
    missed += Math.max(0, Math.round(gap * fps) - 1);
  }
  const expected = Math.max(1, Math.round(((to - from) / speed) * fps));
  return { missedShare: missed / expected, longestMs: Math.round(longest * 1000) };
}

/** Throws when a shot stalled, naming what was measured. */
export function assertSmooth(shot, what, { missedShare, longestMs }) {
  const limits = SMOOTH[what];
  if (missedShare <= limits.missedShare && longestMs <= limits.longestMs) return;
  throw new Error(
    `Shot "${shot}" stuttered: the ${what} missed ${(missedShare * 100).toFixed(1)}% of frames, ` +
      `longest stall ${longestMs} ms (allowed ${limits.missedShare * 100}% and ` +
      `${limits.longestMs} ms). Close other programs and record again, or use --fps=30.`,
  );
}

export function assertLength(seconds) {
  if (seconds >= LENGTH_S.min && seconds <= LENGTH_S.max) return;
  throw new Error(
    `The clip would run ${seconds.toFixed(1)} s; it must be ${LENGTH_S.min} to ${LENGTH_S.max} s.`,
  );
}

/**
 * Refuses a folder inside any copy of this repository unless git confirms that every file to be
 * written there is ignored. A folder outside the repository is allowed.
 */
export function assertIgnored(outDir, names, trees = worktrees()) {
  const folder = resolve(outDir);
  // Copies can nest, so the deepest one holding the folder is the one whose rules apply.
  const tree = trees
    .filter((t) => isInside(folder, t.path))
    .sort((a, b) => b.path.length - a.path.length)[0];
  if (!tree) return;
  const open = names.filter(
    (name) =>
      spawnSync('git', ['check-ignore', '--quiet', '--', join(folder, name)], {
        cwd: tree.path,
      }).status !== 0,
  );
  if (open.length)
    throw new Error(
      `${folder} is inside the repository and git does not ignore what would be written there ` +
        `(such as ${open[0]}). The clip shows real data: use clips/ or a folder outside the ` +
        'repository.',
    );
}

/** The ffmpeg to use: FFMPEG_PATH, else the one on PATH. It must be able to write H.264. */
export function findFfmpeg(env = process.env) {
  const bin = env.FFMPEG_PATH || 'ffmpeg';
  const result = spawnSync(bin, ['-hide_banner', '-encoders'], { encoding: 'utf8' });
  if (result.error || result.status !== 0 || !result.stdout.includes('libx264'))
    throw new Error(
      `ffmpeg with libx264 is needed and "${bin}" does not provide it. Install it (Windows: ` +
        'winget install Gyan.FFmpeg.Essentials) or set FFMPEG_PATH to the program.',
    );
  return bin;
}
