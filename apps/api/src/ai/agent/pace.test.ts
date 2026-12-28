import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ToolTrace } from './agent-state';
import { replaySteps, savedPauseMs } from './pace';

const step = (tool: string) => ({ tool, handle: 't', ok: true, note: '' }) as unknown as ToolTrace;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('savedPauseMs', () => {
  it('stays between two and five seconds', () => {
    expect(savedPauseMs(() => 0)).toBe(2_000);
    expect(savedPauseMs(() => 0.5)).toBe(3_500);
    expect(savedPauseMs(() => 1)).toBe(5_000);
  });
});

describe('replaySteps', () => {
  it('shows each lookup, then the writing, then ends on time', async () => {
    const seen: string[] = [];
    let done = false;
    void replaySteps([step('a'), step('b')], 4_000, {
      onStep: (s) => seen.push(s.tool),
      onWriting: () => seen.push('writing'),
    }).then(() => {
      done = true;
    });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(seen).toEqual([]);
    await vi.advanceTimersByTimeAsync(400);
    expect(seen).toEqual(['a']);
    await vi.advanceTimersByTimeAsync(1_200);
    expect(seen).toEqual(['a', 'b', 'writing']);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1_600);
    expect(done).toBe(true);
  });

  it('waits as long when the answer looked nothing up', async () => {
    const onWriting = vi.fn();
    let done = false;
    void replaySteps([], 2_000, { onWriting }).then(() => {
      done = true;
    });
    await vi.advanceTimersByTimeAsync(1_200);
    expect(onWriting).toHaveBeenCalledOnce();
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(done).toBe(true);
  });

  it('ends early, showing nothing more, once the client is gone', async () => {
    let gone = false;
    let done = false;
    const onStep = vi.fn();
    const onWriting = vi.fn();
    void replaySteps([step('a')], 5_000, { onStep, onWriting, aborted: () => gone }).then(() => {
      done = true;
    });
    gone = true;
    await vi.advanceTimersByTimeAsync(200);
    expect(done).toBe(true);
    expect(onStep).not.toHaveBeenCalled();
    expect(onWriting).not.toHaveBeenCalled();
  });
});
