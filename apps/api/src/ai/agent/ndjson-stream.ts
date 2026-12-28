/** What the two streamed AI routes share: the event shapes and the newline-delimited JSON response. */
import { HttpException, HttpStatus } from '@nestjs/common';
import type { Request, Response } from 'express';
import { z } from 'zod';
import type { StreamKind, StreamRegistry } from '../../common/stream-registry';

/** One tool call, sent as it happens. */
export const stepEventSchema = z.object({
  type: z.literal('step'),
  n: z.number().int(),
  tool: z.string(),
  handle: z.string().nullable(),
  ok: z.boolean(),
  note: z.string(),
});

/** `response` has the same shape as POST /ai/chat's body. */
export const answerEventSchema = z.object({ type: z.literal('answer'), response: z.unknown() });

export const errorEventSchema = z.object({ type: z.literal('error'), message: z.string() });

export interface StreamLimit {
  kind: StreamKind;
  /** Streams of this kind one address may hold at a time. */
  maxPerIp: number;
  /** The message of the 429 when the address already holds them all. */
  busy: string;
}

/**
 * Takes a lease for the caller's address, sends the headers and lets `write` emit one event per
 * line. A closed connection or a shutdown makes `isGone` true, after which nothing more is written.
 */
export async function streamNdjson<E>(
  streams: StreamRegistry,
  limit: StreamLimit,
  req: Request,
  res: Response,
  write: (emit: (event: E) => void, isGone: () => boolean) => Promise<void>,
): Promise<void> {
  const lease = streams.acquire(limit.kind, req.ip ?? 'unknown', limit.maxPerIp);
  if (!lease) throw new HttpException(limit.busy, HttpStatus.TOO_MANY_REQUESTS);

  // The response, not the request: a request's `close` fires once its body is read (Node 16+).
  let gone = false;
  const onClose = (): void => {
    gone = true;
  };
  res.on('close', onClose);
  const shutdown = lease.closed$.subscribe(onClose);

  res.status(200);
  res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();
  const emit = (event: E): void => {
    if (!gone && !res.writableEnded) res.write(`${JSON.stringify(event)}\n`);
  };
  try {
    await write(emit, () => gone);
  } finally {
    shutdown.unsubscribe();
    res.off('close', onClose);
    lease.release();
    if (!res.writableEnded) res.end();
  }
}
