/**
 * The demo's stadium sounds, made in the browser from arithmetic: nothing is downloaded, so there is
 * no licence to keep. Off until the visitor turns it on, and the audio starts only from a click.
 */
export const SOUND_KEY = 'scoutlens-demo-sound';
export type DemoSound = 'kick' | 'crowd' | 'turn';

let context: AudioContext | null = null;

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

export function playSound(name: DemoSound): void {
  if (!soundOn() || !context || context.state === 'closed') return;
  SOUNDS[name](context);
}
