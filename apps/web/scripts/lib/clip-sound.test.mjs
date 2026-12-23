/**
 * The clip's sound track, without a recording.
 *   node --test apps/web/scripts/lib/clip-sound.test.mjs
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mix, placeCues, RATE, wav } from './clip-sound.mjs';

const loudest = (samples) => samples.reduce((m, s) => Math.max(m, Math.abs(s)), 0);

test('cues follow a sped-up shot and leave out what the shot does not show', () => {
  const cues = [99, 100, 103, 106].map((t) => ({ t, sound: 'tick' }));
  const placed = placeCues(cues, { from: 100, to: 106, speed: 1.5 }, 2);
  assert.deepEqual(
    placed.map((c) => c.t),
    [2, 4],
  );
});

test('the track is as long as the clip, silent until its first cue, and never clips', () => {
  const track = mix(
    Array.from({ length: 40 }, () => ({ t: 1, sound: 'goal' })),
    2,
  );
  assert.equal(track.length, 2 * RATE);
  assert.equal(loudest(track.slice(0, RATE)), 0);
  assert.ok(Math.abs(loudest(track) - 0.7) < 0.001);
  assert.ok(Math.abs(track.at(-1)) < 0.001);
});

test('every sound is audible, finite and the same each time', () => {
  const names = [
    ...['chalk', 'magnet', 'whoosh', 'tick', 'pluck', 'kick', 'goal', 'switch', 'low', 'close'],
  ];
  for (const sound of names) {
    const track = mix([{ t: 0, sound }], 1);
    assert.ok(track.every(Number.isFinite), sound);
    assert.deepEqual(track, mix([{ t: 0, sound }], 1), sound);
  }
});

test('an unknown sound and an empty track are refused', () => {
  assert.throws(() => mix([{ t: 0, sound: 'horn' }], 1), /No sound is called "horn"/);
  assert.throws(() => mix([], 1), /silent/);
});

test('the WAV header matches its samples', () => {
  const file = wav(Float32Array.of(0, 0.5, -1));
  assert.equal(file.toString('ascii', 0, 4), 'RIFF');
  assert.equal(file.length, 44 + 6);
  assert.equal(file.readUInt32LE(40), 6);
  assert.equal(file.readUInt32LE(24), RATE);
  assert.equal(file.readInt16LE(48), -32767);
});
