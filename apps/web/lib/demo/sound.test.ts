import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const made = vi.fn();
const param = () => ({
  value: 0,
  setValueAtTime: vi.fn(),
  linearRampToValueAtTime: vi.fn(),
  exponentialRampToValueAtTime: vi.fn(),
});
const node = () => ({
  connect: (next: unknown) => next,
  start: vi.fn(),
  stop: vi.fn(),
  gain: param(),
  frequency: param(),
  Q: param(),
});

class FakeContext {
  state = 'running';
  currentTime = 0;
  sampleRate = 100;
  destination = {};
  constructor() {
    made();
  }
  createBuffer = (_: number, length: number) => ({
    getChannelData: () => new Float32Array(length),
  });
  createBufferSource = node;
  createBiquadFilter = node;
  createGain = node;
  createOscillator = node;
}

beforeEach(() => {
  vi.resetModules();
  made.mockReset();
  window.localStorage.clear();
  vi.stubGlobal('AudioContext', FakeContext);
});
afterEach(() => vi.unstubAllGlobals());

describe('the demo’s sounds', () => {
  it('are off until turned on, and start no audio while off', async () => {
    const sound = await import('./sound');
    expect(sound.soundOn()).toBe(false);
    sound.unlockSound();
    sound.playSound('kick');
    expect(made).not.toHaveBeenCalled();
  });

  it('play once turned on, and the choice is remembered', async () => {
    const sound = await import('./sound');
    sound.setSound(true);
    for (const name of ['kick', 'crowd', 'turn'] as const) sound.playSound(name);
    expect(made).toHaveBeenCalledOnce();
    vi.resetModules();
    const again = await import('./sound');
    expect(again.soundOn()).toBe(true);
    // Remembered, but no audio before a click.
    again.playSound('kick');
    expect(made).toHaveBeenCalledOnce();
    again.setSound(false);
    expect(again.soundOn()).toBe(false);
  });
});

describe('the recordings', () => {
  const fetched = () => {
    const fetch = vi.fn(() => Promise.reject(new Error('offline')));
    vi.stubGlobal('fetch', fetch);
    return fetch;
  };

  it('are fetched only once sound is on', async () => {
    const fetch = fetched();
    const sound = await import('./sound');
    sound.unlockSound();
    expect(fetch).not.toHaveBeenCalled();
    sound.setSound(true);
    expect(fetch).toHaveBeenCalledTimes(7);
    expect(fetch).toHaveBeenCalledWith('/sounds/goal.mp3');
  });

  it('leave a made crowd when they cannot load', async () => {
    fetched();
    const sound = await import('./sound');
    sound.setSound(true);
    await Promise.resolve();
    expect(() => {
      sound.playRunUp(5000)();
      sound.roar();
    }).not.toThrow();
  });

  /** Everything loaded, each buffer named by its file; returns what has been played. */
  async function crowds() {
    const played: string[] = [];
    vi.stubGlobal('fetch', (url: string) =>
      Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(url) }),
    );
    vi.stubGlobal(
      'AudioContext',
      class extends FakeContext {
        decodeAudioData = (url: unknown) => Promise.resolve(url);
        override createBufferSource = () => {
          const source = { ...node(), buffer: '' };
          source.start = vi.fn(() => played.push(source.buffer));
          return source;
        };
      },
    );
    const sound = await import('./sound');
    sound.setSound(true);
    await new Promise((resolve) => setTimeout(resolve));
    return { sound, played };
  }

  it('take turns at the goals, all four before any comes back', async () => {
    const { sound, played } = await crowds();
    for (let i = 0; i < 8; i += 1) sound.roar();
    expect(new Set(played.slice(0, 4)).size).toBe(4);
    expect(played.slice(4)).toEqual(played.slice(0, 4));
  });

  it('never play the same cheer twice running, around one a moment asked for', async () => {
    const { sound, played } = await crowds();
    sound.roar();
    sound.roar('goal-erupt');
    for (let i = 0; i < 6; i += 1) sound.roar();
    expect(played[1]).toBe('/sounds/goal-erupt.mp3');
    played.forEach((name, i) => expect(name).not.toBe(played[i - 1]));
  });

  it('change the crowd under each move', async () => {
    const { sound, played } = await crowds();
    for (let i = 0; i < 3; i += 1) sound.playRunUp(3000);
    expect(new Set(played).size).toBe(3);
  });
});
