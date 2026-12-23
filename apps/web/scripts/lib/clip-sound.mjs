/**
 * The demo clip's sound effects, made from arithmetic: a cue sheet in, a WAV file out. The app
 * itself makes no sound, so these exist only in the recording.
 *
 * Design position: nothing is sampled or downloaded, so there is no licence to keep. Each sound
 * is tied to one thing the viewer sees land, and the noise is seeded, so the same cue sheet always
 * gives the same file.
 */
export const RATE = 48_000;
/** The loudest sample in the file, about -3 dBFS: headroom for the AAC encoder. */
const PEAK = 0.7;
const TAU = Math.PI * 2;
/** Major pentatonic steps in semitones: any two sound well together, however fast goals come. */
const SCALE = [0, 2, 4, 7, 9];
const note = (step) =>
  392 * 2 ** ((SCALE[step % SCALE.length] + 12 * Math.floor(step / SCALE.length)) / 12);

/** Small seeded generator (mulberry32), giving -1 to 1. */
function noise(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 31 - 1;
  };
}

/** A tone gliding from `from` to `to` hertz, with a 2 ms attack so it never clicks. */
function tone(seconds, { from, to = from, decay, gain }) {
  let phase = 0;
  return Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => {
    const t = i / RATE;
    phase += (TAU * (to + (from - to) * Math.exp(-t / 0.02))) / RATE;
    const end = Math.min(1, (seconds - t) / 0.01);
    return Math.sin(phase) * gain * Math.min(1, t / 0.002) * Math.exp(-t / decay) * end;
  });
}

/** Noise through a band-pass whose centre moves from `from` to `to` hertz, shaped by `envelope`. */
function air(seconds, { from, to = from, q = 1, gain, envelope, seed }) {
  const next = noise(seed);
  let low = 0;
  let band = 0;
  return Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => {
    const share = i / (seconds * RATE);
    const f = 2 * Math.sin((Math.PI * from * (to / from) ** share) / RATE);
    low += f * band;
    band += f * (next() - low - band / q);
    return band * gain * envelope(share);
  });
}

const swell = (share) => Math.sin(Math.PI * share) ** 2;
const fall = (share) => Math.min(1, share / 0.02) * (1 - share) ** 3;

function layer(...parts) {
  const out = new Float32Array(Math.max(...parts.map((p) => p.length)));
  for (const part of parts) for (let i = 0; i < part.length; i++) out[i] += part[i];
  return out;
}

const pluck = (hz, gain, decay = 0.22) =>
  layer(
    tone(decay * 5, { from: hz, decay, gain }),
    tone(decay * 2, { from: hz * 4, decay: decay / 5, gain: gain * 0.22 }),
  );

const magnet = (gain, seed) =>
  layer(
    air(0.03, { from: 3200, q: 1.2, gain: gain * 0.9, envelope: fall, seed }),
    tone(0.12, { from: 1100, to: 620, decay: 0.018, gain: gain * 0.5 }),
    tone(0.2, { from: 210, to: 120, decay: 0.045, gain }),
  );

/** Every sound by name. `step` picks the note where there is one; `seed` varies the noise. */
const SOUNDS = {
  /** The glass's rim and lines being drawn. */
  chalk: (_, seed) => air(0.5, { from: 1800, to: 3000, q: 1.5, gain: 0.05, envelope: swell, seed }),
  /** A magnet snapping onto the board. */
  magnet: (_, seed) => magnet(0.42, seed),
  /** The glass jumping to the header, the board lighting up. */
  whoosh: (_, seed) => air(0.5, { from: 350, to: 1500, q: 1.3, gain: 0.3, envelope: swell, seed }),
  /** One of Home's shots landing: quiet, because about twenty land every second. */
  tick: (_, seed) =>
    layer(
      air(0.012, { from: 2400, q: 1.5, gain: 0.07, envelope: fall, seed }),
      tone(0.05, { from: 520 + (seed % 7) * 30, to: 380, decay: 0.01, gain: 0.05 }),
    ),
  /** One of Home's goals landing, a note higher each time. */
  pluck: (step) => pluck(note(step), 0.2),
  /** The ball being struck in the replay. */
  kick: (_, seed) =>
    layer(
      tone(0.22, { from: 190, to: 75, decay: 0.05, gain: 0.5 }),
      air(0.02, { from: 1400, q: 0.9, gain: 0.35, envelope: fall, seed }),
    ),
  /** The net, then a chord. */
  goal: (_, seed) => {
    const chord = [0, 2, 3, 5].map((step, i) => {
      const at = Math.round((0.12 + i * 0.07) * RATE);
      const struck = pluck(note(step), 0.24, 0.45);
      const late = new Float32Array(at + struck.length);
      late.set(struck, at);
      return late;
    });
    const net = air(0.45, { from: 2600, to: 1500, q: 0.8, gain: 0.3, envelope: fall, seed });
    return layer(net, ...chord);
  },
  /** The floodlights' switch. */
  switch: (_, seed) =>
    layer(
      tone(0.5, { from: 130, to: 62, decay: 0.14, gain: 0.5 }),
      air(0.02, { from: 1800, q: 1, gain: 0.3, envelope: fall, seed }),
    ),
  /** A low, soft note under the case study's question. */
  low: () => layer(pluck(196, 0.26, 0.5), pluck(294, 0.13, 0.5)),
  /** The closing sentence. */
  close: () => layer(pluck(note(0), 0.2, 0.55), pluck(note(3), 0.16, 0.55), pluck(196, 0.2, 0.6)),
};

/** Moves a shot's cues from the page's clock to the clip's, dropping any outside the shot. */
export function placeCues(cues, { from, to, speed = 1 }, startsAt) {
  return cues
    .filter((cue) => cue.t >= from && cue.t < to)
    .map((cue) => ({ ...cue, t: startsAt + (cue.t - from) / speed }));
}

/** Mixes the cues into one track exactly `seconds` long. */
export function mix(cues, seconds) {
  const track = new Float32Array(Math.round(seconds * RATE));
  cues.forEach(({ t, sound, step = 0 }, index) => {
    const make = SOUNDS[sound];
    if (!make) throw new Error(`No sound is called "${sound}".`);
    const samples = make(step, index + 1);
    const at = Math.round(t * RATE);
    for (let i = 0; i < samples.length && at + i < track.length; i++) track[at + i] += samples[i];
  });
  let peak = 0;
  for (const s of track) peak = Math.max(peak, Math.abs(s));
  if (!peak) throw new Error('The sound track is silent: no cue fell inside the clip.');
  // The last quarter second fades, so a ringing note is not cut off by the end of the file.
  const fade = RATE / 4;
  return track.map((s, i) => ((s * PEAK) / peak) * Math.min(1, (track.length - i) / fade));
}

/** 16-bit mono PCM in a WAV file. */
export function wav(samples) {
  const out = Buffer.alloc(44 + samples.length * 2);
  out.write('RIFF', 0);
  out.writeUInt32LE(36 + samples.length * 2, 4);
  out.write('WAVEfmt ', 8);
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(1, 22);
  out.writeUInt32LE(RATE, 24);
  out.writeUInt32LE(RATE * 2, 28);
  out.writeUInt16LE(2, 32);
  out.writeUInt16LE(16, 34);
  out.write('data', 36);
  out.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((s, i) => out.writeInt16LE(Math.round(s * 32767), 44 + i * 2));
  return out;
}
