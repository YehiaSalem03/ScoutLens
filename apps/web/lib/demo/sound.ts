/**
 * The demo's stadium sounds. The crowds under a move and the cheers at its goal are recordings in
 * public/sounds (credited in docs/DATA_LICENCES.md), and take turns so that no two goals running
 * sound the same; the kick, the card turn and a stand-in crowd are made in the browser from
 * arithmetic. Off until the visitor turns it on, the audio starts only from a click, and the
 * recordings are fetched only once it is on.
 */
export const SOUND_KEY = 'scoutlens-demo-sound';
export type DemoSound = 'kick' | 'crowd' | 'turn';

let context: AudioContext | null = null;

/** In the order they take turns. */
const CHEERS = ['goal', 'goal-erupt', 'goal-goool', 'goal-applause'] as const;
export type Cheer = (typeof CHEERS)[number];
const RUN_UPS = ['build', 'build-rise', 'build-swell'] as const;
type RunUp = (typeof RUN_UPS)[number];
type Recording = Cheer | RunUp;
const loaded: Partial<Record<Recording, AudioBuffer>> = {};
const asked = new Set<Recording>();

/** How far into each run-up its shout peaks, in seconds. */
const SHOUT_AT: Record<RunUp, number> = { build: 8.4, 'build-rise': 7.5, 'build-swell': 7.2 };
/** The quiet start of a run-up, repeated under a move longer than it. */
const MURMUR = 4;

/** Ahead of the move, so the roar is never late. One that cannot load leaves the made crowd. */
function fetchRecordings(ctx: AudioContext): void {
  for (const name of [...RUN_UPS, ...CHEERS]) {
    if (asked.has(name)) continue;
    asked.add(name);
    void fetch(`/sounds/${name}.mp3`)
      .then((response) => (response.ok ? response.arrayBuffer() : Promise.reject()))
      .then((bytes) => ctx.decodeAudioData(bytes))
      .then((buffer) => {
        loaded[name] = buffer;
      })
      .catch(() => asked.delete(name));
  }
}

export function soundOn(): boolean {
  try {
    return window.localStorage.getItem(SOUND_KEY) === '1';
  } catch {
    return false;
  }
}

export function setSound(on: boolean): void {
  try {
    window.localStorage.setItem(SOUND_KEY, on ? '1' : '0');
  } catch {
    // Blocked storage: the choice just does not last.
  }
  if (on) unlockSound();
}

/** Call from a click: a browser lets audio start nowhere else. */
export function unlockSound(): void {
  if (!soundOn() || typeof window.AudioContext === 'undefined') return;
  context ??= new window.AudioContext();
  if (context.state === 'suspended') void context.resume();
  fetchRecordings(context);
}

function noise(ctx: AudioContext, seconds: number): AudioBufferSourceNode {
  const buffer = ctx.createBuffer(1, Math.ceil(seconds * ctx.sampleRate), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  return source;
}

/** Noise through a band-pass moving from `from` to `to` hertz, louder until `peak`, then fading. */
function air(
  ctx: AudioContext,
  {
    seconds,
    from,
    to = from,
    q,
    gain,
    peak,
  }: Record<'seconds' | 'from' | 'q' | 'gain' | 'peak', number> & { to?: number },
): void {
  const at = ctx.currentTime;
  const source = noise(ctx, seconds);
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.value = q;
  filter.frequency.setValueAtTime(from, at);
  filter.frequency.exponentialRampToValueAtTime(to, at + seconds);
  const level = ctx.createGain();
  level.gain.setValueAtTime(0.0001, at);
  level.gain.exponentialRampToValueAtTime(gain, at + seconds * peak);
  level.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
  source.connect(filter).connect(level).connect(ctx.destination);
  source.start(at);
}

/** A boot on a ball: a falling tone under a click. */
function kick(ctx: AudioContext): void {
  const at = ctx.currentTime;
  const tone = ctx.createOscillator();
  tone.frequency.setValueAtTime(190, at);
  tone.frequency.exponentialRampToValueAtTime(70, at + 0.12);
  const level = ctx.createGain();
  level.gain.setValueAtTime(0.5, at);
  level.gain.exponentialRampToValueAtTime(0.0001, at + 0.22);
  tone.connect(level).connect(ctx.destination);
  tone.start(at);
  tone.stop(at + 0.23);
  air(ctx, { seconds: 0.04, from: 1400, q: 0.9, gain: 0.3, peak: 0.1 });
}

const SOUNDS: Record<DemoSound, (ctx: AudioContext) => void> = {
  kick,
  /** A crowd rising to a goal. */
  crowd: (ctx) => {
    air(ctx, { seconds: 2.6, from: 500, to: 900, q: 0.8, gain: 0.22, peak: 0.35 });
    air(ctx, { seconds: 2.2, from: 1200, to: 1900, q: 1.4, gain: 0.08, peak: 0.45 });
  },
  /** Card stock turning over. */
  turn: (ctx) => air(ctx, { seconds: 0.28, from: 1800, to: 3400, q: 1.5, gain: 0.14, peak: 0.5 }),
};

const ready = () => (soundOn() && context && context.state !== 'closed' ? context : null);

export function playSound(name: DemoSound): void {
  const ctx = ready();
  if (ctx) SOUNDS[name](ctx);
}

/** A recording through its own volume, from `when`. */
function recording(ctx: AudioContext, buffer: AudioBuffer, when: number, offset = 0) {
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const level = ctx.createGain();
  level.gain.value = 0.8;
  source.connect(level).connect(ctx.destination);
  source.start(when, offset);
  return { source, level };
}

/** Whose turn it is among the recordings that have loaded, passing over the one heard last. */
function turns<Name extends Recording>(order: readonly Name[]) {
  let turn = -1;
  let last: Name | undefined;
  return (asked?: Name): AudioBuffer | undefined => {
    let name = asked && loaded[asked] ? asked : undefined;
    for (let i = 0; !name && i < order.length; i += 1) {
      turn = (turn + 1) % order.length;
      const next = order[turn]!;
      if (loaded[next] && next !== last) name = next;
    }
    // With only one loaded, it is that one again.
    name ??= last;
    last = name;
    return name && loaded[name];
  };
}
const nextRunUp = turns(RUN_UPS);
const nextCheer = turns(CHEERS);

/**
 * The crowd under a move whose shot is struck in `ms`: the run-up is entered part-way, so that its
 * shout meets the shot. Returns how to stop it, over the given seconds.
 */
export function playRunUp(ms: number): (fade?: number) => void {
  const ctx = ready();
  if (!ctx) return () => {};
  const at = ctx.currentTime;
  const seconds = ms / 1000;
  const parts: ReturnType<typeof recording>[] = [];
  const runUp = nextRunUp();
  if (runUp) {
    const early = seconds - SHOUT_AT[RUN_UPS.find((name) => loaded[name] === runUp)!];
    if (early > 0) {
      const murmur = recording(ctx, runUp, at);
      murmur.source.loop = true;
      murmur.source.loopEnd = MURMUR;
      murmur.source.stop(at + early);
      parts.push(murmur);
    }
    parts.push(recording(ctx, runUp, at + Math.max(0, early), Math.max(0, -early)));
  } else {
    air(ctx, { seconds: seconds + 0.5, from: 400, to: 1000, q: 0.8, gain: 0.16, peak: 0.9 });
  }
  return (fade = 0.3) => {
    const now = ctx.currentTime;
    for (const { source, level } of parts) {
      level.gain.setValueAtTime(level.gain.value, now);
      level.gain.linearRampToValueAtTime(0.0001, now + fade);
      source.stop(now + fade);
    }
  };
}

/** A crowd murmuring under a count, rising for a moment when something happens. */
export function playMurmur(crowd: 'build' | 'build-rise' = 'build'): {
  lift: () => void;
  stop: (fade?: number) => void;
} {
  const ctx = ready();
  if (!ctx) return { lift: () => {}, stop: () => {} };
  const buffer = loaded[crowd];
  const level = ctx.createGain();
  let source: AudioBufferSourceNode;
  let base: number;
  let from: AudioNode;
  if (buffer) {
    source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loopEnd = MURMUR;
    from = source;
    // The second crowd was recorded further off.
    base = crowd === 'build' ? 0.35 : 0.5;
  } else {
    source = noise(ctx, MURMUR);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 600;
    filter.Q.value = 0.8;
    from = source.connect(filter);
    base = 0.08;
  }
  source.loop = true;
  level.gain.value = base;
  from.connect(level).connect(ctx.destination);
  source.start(ctx.currentTime);
  return {
    lift: () => {
      const now = ctx.currentTime;
      level.gain.cancelScheduledValues(now);
      level.gain.setValueAtTime(level.gain.value, now);
      level.gain.linearRampToValueAtTime(base * 2.5, now + 0.1);
      level.gain.linearRampToValueAtTime(base, now + 0.7);
    },
    stop: (fade = 0.3) => {
      const now = ctx.currentTime;
      level.gain.cancelScheduledValues(now);
      level.gain.setValueAtTime(level.gain.value, now);
      level.gain.linearRampToValueAtTime(0.0001, now + fade);
      source.stop(now + fade);
    },
  };
}

let cheering: ReturnType<typeof recording> | null = null;

/** The crowd at a goal: the next cheer in turn, or the one a moment asks for. */
export function roar(cheer?: Cheer): void {
  const ctx = ready();
  if (!ctx) return;
  const buffer = nextCheer(cheer);
  if (!buffer) return SOUNDS.crowd(ctx);
  // Two cheers at once are only noise: the one before makes way.
  if (cheering) {
    const { source, level } = cheering;
    level.gain.setValueAtTime(level.gain.value, ctx.currentTime);
    level.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + 0.4);
    source.stop(ctx.currentTime + 0.4);
  }
  cheering = recording(ctx, buffer, ctx.currentTime);
}
