/**
 * The recorder's rules, without a browser.
 *   node --test apps/web/scripts/lib/clip.test.mjs
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { ROOT } from '../../../../scripts/lib/repo.mjs';
import {
  assertIgnored,
  assertLength,
  assertSmooth,
  CREDIT,
  findFfmpeg,
  jpegSize,
  pageSize,
  sampleFrames,
  smoothness,
} from './clip.mjs';

/** Captured frames at the given times. */
const at = (...times) => times.map((t) => ({ t }));
const every = (step, count) => Array.from({ length: count }, (_, i) => i * step);

describe('sampleFrames', () => {
  test('takes the newest frame painted by each video frame', () => {
    const picked = sampleFrames(at(0, 0.3, 0.35, 0.9), { from: 0.1, to: 1.1, fps: 5 });
    assert.deepEqual(
      picked.map((f) => f.t),
      [0, 0.3, 0.35, 0.35, 0.9],
    );
  });

  test('plays a stretch faster by stepping further through it', () => {
    const picked = sampleFrames(at(...every(0.5, 7)), { from: 0, to: 3, fps: 2, speed: 1.5 });
    assert.deepEqual(
      picked.map((f) => f.t),
      [0, 0.5, 1.5, 2],
    );
  });

  test('refuses a shot that starts before the recording or ends before it starts', () => {
    assert.throws(() => sampleFrames(at(1), { from: 0, to: 2, fps: 60 }), /started after/);
    assert.throws(() => sampleFrames(at(0), { from: 2, to: 1, fps: 60 }), /out of order/);
  });
});

describe('smoothness', () => {
  test('finds nothing missing at a steady rate', () => {
    const measured = smoothness(every(1 / 60, 121), { from: 0, to: 2, fps: 60 });
    assert.equal(measured.missedShare, 0);
    assert.equal(measured.longestMs, 17);
  });

  test('counts the frames lost in a stall, scaled by the playing speed', () => {
    const times = every(1 / 60, 121).filter((t) => t <= 0.5 || t >= 0.8);
    const real = smoothness(times, { from: 0, to: 2, fps: 60 });
    assert.equal(real.longestMs, 300);
    assert.equal(real.missedShare, 17 / 120);
    assert.equal(smoothness(times, { from: 0, to: 2, fps: 60, speed: 1.5 }).longestMs, 200);
  });

  test('a stall at the edge of a shot counts too', () => {
    assert.equal(smoothness([1], { from: 0, to: 1.1, fps: 60 }).longestMs, 1000);
  });

  test('stops the recording with the figures', () => {
    assertSmooth('goal', 'page', { missedShare: 0.02, longestMs: 90 });
    assert.throws(
      () => assertSmooth('goal', 'page', { missedShare: 0.02, longestMs: 400 }),
      /"goal" stuttered: the page .*400 ms/,
    );
    assertSmooth('splash', 'page', { missedShare: 0.15, longestMs: 60 });
    assert.throws(
      () => assertSmooth('splash', 'capture', { missedShare: 0.15, longestMs: 60 }),
      /15\.0% of frames/,
    );
  });
});

test('the clip must run 20 to 30 seconds', () => {
  assertLength(20);
  assertLength(30);
  assert.throws(() => assertLength(19.9), /19\.9 s/);
  assert.throws(() => assertLength(30.1), /30\.1 s/);
});

test('the window covers the page picture at each scale', () => {
  assert.deepEqual(pageSize(1.2), { width: 1600, height: 847 });
  assert.deepEqual(pageSize(1.125), { width: 1707, height: 904 });
});

test('reads the size from a JPEG frame header', () => {
  const app0 = [0xff, 0xe0, 0x00, 0x04, 0x00, 0x00];
  const sof0 = [0xff, 0xc0, 0x00, 0x11, 0x08, 0x03, 0xf9, 0x07, 0x80, 0x03];
  const data = Buffer.from([0xff, 0xd8, ...app0, ...sof0]);
  assert.deepEqual(jpegSize(data), { width: 1920, height: 1017 });
});

describe('assertIgnored', () => {
  const names = ['clip.mp4', 'contact-sheet.png', 'timing.json'];

  test('accepts an ignored folder and one outside the repository', () => {
    assertIgnored(join(ROOT, 'clips'), names);
    assertIgnored(join(tmpdir(), 'clips'), names);
  });

  test('refuses a folder git would let into a commit', () => {
    for (const folder of [ROOT, join(ROOT, 'docs', 'media'), join(ROOT, '.git', 'clips')])
      assert.throws(() => assertIgnored(folder, names), /does not ignore/);
  });
});

test('says what to do without ffmpeg', () => {
  assert.throws(() => findFfmpeg({ FFMPEG_PATH: join(ROOT, 'no-such-ffmpeg') }), /FFMPEG_PATH/);
});

test('the strip carries the same credit as the app', () => {
  const strings = readFileSync(
    fileURLToPath(new URL('../../lib/strings.ts', import.meta.url)),
    'utf8',
  );
  assert.ok(strings.includes(`attribution: '${CREDIT}'`));
});
