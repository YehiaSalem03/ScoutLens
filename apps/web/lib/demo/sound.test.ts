import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const made = vi.fn();
const param = () => ({ value: 0, setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() });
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
