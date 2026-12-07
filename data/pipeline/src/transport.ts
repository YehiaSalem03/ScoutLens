/**
 * Transport: HOW we read bytes (HTTP with retry, or a local directory for fixtures).
 * What is read and which fields matter live in the provider, never here
 * (the transport/connector split from the connectors reference).
 *
 * Design position: absorb the host's defects once. GitHub's raw host rate-limits
 * (429) and drops connections under a long download, so retryable failures back off
 * and retry; a 404 is a fact about the data (a match that does not exist), not a
 * transient fault, so it fails fast and the caller records it. Bodies are decoded as
 * UTF-8 explicitly: a locale-dependent decode produced "CÃ©sar" in discovery (trap 3).
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export interface Transport {
  /** Returns the body text. Throws TransportError; `status` 404 means "does not exist". */
  getText(path: string): Promise<string>;
}

export class TransportError extends Error {
  readonly status: number | null;
  readonly retryable: boolean;
  constructor(message: string, status: number | null, retryable: boolean) {
    super(message);
    this.name = 'TransportError';
    this.status = status;
    this.retryable = retryable;
  }
}

/** Statuses worth retrying: rate limiting and transient server faults. 400/401/403/404/422 are not. */
const RETRYABLE_STATUSES = new Set([408, 425, 429, 500, 502, 503, 504]);

/** Cap on one backoff wait, so a long run never sleeps for minutes on one file. */
const MAX_BACKOFF_MS = 8_000;

export interface HttpTransportOptions {
  retries?: number;
  baseDelayMs?: number;
  /** Pause after each successful request, to stay polite to the host. */
  requestGapMs?: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

const realSleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export class HttpTransport implements Transport {
  private readonly retries: number;
  private readonly baseDelayMs: number;
  private readonly requestGapMs: number;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;

  private readonly baseUrl: string;

  constructor(baseUrl: string, options: HttpTransportOptions = {}) {
    this.baseUrl = baseUrl;
    this.retries = options.retries ?? 5;
    this.baseDelayMs = options.baseDelayMs ?? 500;
    this.requestGapMs = options.requestGapMs ?? 0;
    this.timeoutMs = options.timeoutMs ?? 60_000;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.sleep = options.sleep ?? realSleep;
  }

  async getText(path: string): Promise<string> {
    const url = `${this.baseUrl}/${path}`;
    let lastError: TransportError | null = null;
    for (let attempt = 0; attempt <= this.retries; attempt++) {
      try {
        const res = await this.fetchImpl(url, { signal: AbortSignal.timeout(this.timeoutMs) });
        if (res.ok) {
          const text = new TextDecoder('utf-8').decode(await res.arrayBuffer());
          if (this.requestGapMs > 0) await this.sleep(this.requestGapMs);
          return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
        }
        const retryable = RETRYABLE_STATUSES.has(res.status);
        lastError = new TransportError(`GET ${path} -> ${res.status}`, res.status, retryable);
        if (!retryable) throw lastError;
        const retryAfter = Number(res.headers.get('retry-after'));
        const wait = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : null;
        if (attempt < this.retries)
          await this.sleep(Math.min(MAX_BACKOFF_MS, wait ?? this.backoff(attempt)));
      } catch (err) {
        if (err instanceof TransportError && !err.retryable) throw err;
        if (!(err instanceof TransportError)) {
          lastError = new TransportError(`GET ${path} failed: ${String(err)}`, null, true);
          if (attempt < this.retries) await this.sleep(this.backoff(attempt));
        }
      }
    }
    throw lastError ?? new TransportError(`GET ${path} failed`, null, true);
  }

  private backoff(attempt: number): number {
    return Math.min(MAX_BACKOFF_MS, this.baseDelayMs * 2 ** attempt);
  }
}

/** Reads a directory laid out like the open-data repo. Used by the committed fixtures. */
export class FileTransport implements Transport {
  private readonly rootDir: string;

  constructor(rootDir: string) {
    this.rootDir = rootDir;
  }

  async getText(path: string): Promise<string> {
    try {
      const text = await readFile(join(this.rootDir, path), 'utf8');
      return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        throw new TransportError(`GET ${path} -> 404`, 404, false);
      }
      throw err;
    }
  }
}
