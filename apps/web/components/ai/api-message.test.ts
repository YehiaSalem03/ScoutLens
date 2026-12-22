import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, readNdjsonStream } from '@/lib/api';
import { limitMessage } from './api-message';

afterEach(() => {
  vi.unstubAllGlobals();
});

const body = JSON.stringify({ statusCode: 429, message: 'Come back tomorrow.' });

describe('limitMessage', () => {
  it("reads the API's sentence from a 429 and from nothing else", () => {
    expect(limitMessage(new ApiError(body, 429))).toBe('Come back tomorrow.');
    expect(limitMessage(new ApiError(body, 500))).toBeNull();
    expect(limitMessage(new ApiError('<html>', 429))).toBeNull();
    expect(limitMessage(new Error(body))).toBeNull();
  });

  it('reads it from a stream that was refused before it started', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body, { status: 429 })));
    const failure = await readNdjsonStream('/ai/chat/stream', {}, () => undefined).catch(
      (e: unknown) => e,
    );
    expect(limitMessage(failure)).toBe('Come back tomorrow.');
  });
});
