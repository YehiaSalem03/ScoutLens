import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, parseNdjsonLine, readNdjsonStream, type ChatStreamEvent } from './api';

function streamOf(chunks: string[]): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const c of chunks) controller.enqueue(encoder.encode(c));
      controller.close();
    },
  });
  return new Response(body, { status: 200 });
}

afterEach(() => vi.unstubAllGlobals());

describe('parseNdjsonLine', () => {
  it('returns an event, and null for a stray or unknown line', () => {
    expect(parseNdjsonLine('{"type":"start"}')).toEqual({ type: 'start' });
    expect(parseNdjsonLine('{"type":"mystery"}')).toBeNull();
    expect(parseNdjsonLine('not json')).toBeNull();
    expect(parseNdjsonLine('null')).toBeNull();
  });
});

describe('readNdjsonStream', () => {
  it('joins an event split across chunks, skips malformed lines and reads an unterminated last line', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          streamOf([
            '{"type":"start"}\n{"type":"ste',
            'p","n":1,"tool":"search_players","handle":null,"ok":true,"note":"x"}\n',
            'garbage\n\n',
            '{"type":"error","message":"late"}',
          ]),
        ),
    );
    const seen: ChatStreamEvent[] = [];
    await readNdjsonStream<ChatStreamEvent>('/ai/chat/stream', { a: 1 }, (e) => seen.push(e));
    expect(seen.map((e) => e.type)).toEqual(['start', 'step', 'error']);
  });

  it('throws an ApiError with the status for a non-200 start', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('no', { status: 429 })));
    await expect(readNdjsonStream('/ai/chat/stream', {}, () => undefined)).rejects.toMatchObject({
      status: 429,
    });
    await expect(readNdjsonStream('/ai/chat/stream', {}, () => undefined)).rejects.toBeInstanceOf(
      ApiError,
    );
  });
});
