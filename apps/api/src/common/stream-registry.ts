/**
 * Registry of open long-lived streams (replay SSE now, investigate NDJSON in 6d).
 *
 * Design position: a stream is a resource with an owner (a client socket) and a deadline (process
 * shutdown). Both ends must be able to close it, or a dropped browser tab leaves a timer running
 * for the rest of the match and a SIGTERM waits on streams that never finish. Every stream takes
 * a lease here; the lease gives the stream a `closed$` that fires on shutdown and counts it per
 * client IP, so the per-IP concurrency cap (PLAN.md section 7) is enforced where the streams are
 * actually counted, not estimated from request rates.
 */
import { Global, Injectable, Module, type BeforeApplicationShutdown } from '@nestjs/common';
import { Subject, type Observable } from 'rxjs';

export type StreamKind = 'replay' | 'investigate' | 'chat';

export interface StreamLease {
  /** Emits once when the process is shutting down; pipe `takeUntil` on it. */
  readonly closed$: Observable<void>;
  /** Idempotent: safe from `finalize` however the stream ended. */
  release(): void;
}

@Injectable()
export class StreamRegistry implements BeforeApplicationShutdown {
  private readonly open = new Map<symbol, { kind: StreamKind; ip: string }>();
  private readonly shutdown$ = new Subject<void>();

  /** Returns undefined when `ip` already holds `maxPerIp` streams of this kind. */
  acquire(kind: StreamKind, ip: string, maxPerIp: number): StreamLease | undefined {
    if (this.count(kind, ip) >= maxPerIp) return undefined;
    const key = Symbol(kind);
    this.open.set(key, { kind, ip });
    return {
      closed$: this.shutdown$.asObservable(),
      release: () => {
        this.open.delete(key);
      },
    };
  }

  /** Open streams, optionally of one kind (and one IP). Tests assert 0 after an abort. */
  count(kind?: StreamKind, ip?: string): number {
    let n = 0;
    for (const s of this.open.values()) {
      if ((kind === undefined || s.kind === kind) && (ip === undefined || s.ip === ip)) n++;
    }
    return n;
  }

  /**
   * Runs BEFORE the HTTP server is closed on purpose: `server.close()` waits for open connections,
   * so completing streams in `onApplicationShutdown` (which runs after it) would wait on streams
   * that only this call can end. Completing (not destroying) lets Nest finish each response cleanly.
   */
  beforeApplicationShutdown(): void {
    this.shutdown$.next();
    this.shutdown$.complete();
  }
}

@Global()
@Module({ providers: [StreamRegistry], exports: [StreamRegistry] })
export class StreamsModule {}
