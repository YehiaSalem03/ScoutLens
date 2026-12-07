/**
 * Wikidata SPARQL client: HOW the query is sent (POST, retry, polite gap).
 *
 * Design position: the public endpoint answers 429 under load and 5xx on a slow query,
 * both transient, so those back off and retry (honouring Retry-After). A 400 means OUR
 * query is malformed and retrying cannot fix it, so it fails fast with the server's
 * message. Wikidata's user-agent policy asks automated clients to identify themselves;
 * the agent is generic on purpose (no personal contact details in outbound requests).
 */
import type { SparqlResponse } from './wikidata.ts';

export const WIKIDATA_SPARQL_URL = 'https://query.wikidata.org/sparql';

const USER_AGENT = 'ScoutLens-pipeline/0.1 (open-source football scouting; age enrichment)';

/** Statuses worth retrying: rate limiting, timeouts and transient server faults. */
const RETRYABLE_STATUSES = new Set([408, 425, 429, 500, 502, 503, 504]);

/** Cap on one wait, so a long run never sleeps for minutes on one batch. */
const MAX_BACKOFF_MS = 30_000;

export interface SparqlClientOptions {
  endpoint?: string;
  retries?: number;
  baseDelayMs?: number;
  /** Pause after each successful request. */
  requestGapMs?: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

export class SparqlError extends Error {
  readonly status: number | null;
  constructor(message: string, status: number | null) {
    super(message);
    this.name = 'SparqlError';
    this.status = status;
  }
}

const realSleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export class SparqlClient {
  private readonly endpoint: string;
  private readonly retries: number;
  private readonly baseDelayMs: number;
  private readonly requestGapMs: number;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(options: SparqlClientOptions = {}) {
    this.endpoint = options.endpoint ?? WIKIDATA_SPARQL_URL;
    this.retries = options.retries ?? 4;
    this.baseDelayMs = options.baseDelayMs ?? 2_000;
    this.requestGapMs = options.requestGapMs ?? 500;
    this.timeoutMs = options.timeoutMs ?? 60_000;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.sleep = options.sleep ?? realSleep;
  }

  async query(sparql: string): Promise<SparqlResponse> {
    let lastError: unknown;
    for (let attempt = 0; attempt <= this.retries; attempt++) {
      let waitMs = Math.min(this.baseDelayMs * 2 ** attempt, MAX_BACKOFF_MS);
      try {
        const res = await this.fetchImpl(this.endpoint, {
          method: 'POST',
          headers: {
            accept: 'application/sparql-results+json',
            'content-type': 'application/x-www-form-urlencoded; charset=utf-8',
            'user-agent': USER_AGENT,
          },
          body: new URLSearchParams({ query: sparql }).toString(),
          signal: AbortSignal.timeout(this.timeoutMs),
        });
        if (res.ok) {
          const body = (await res.json()) as SparqlResponse;
          if (this.requestGapMs > 0) await this.sleep(this.requestGapMs);
          return body;
        }
        const detail = (await res.text()).slice(0, 300);
        if (!RETRYABLE_STATUSES.has(res.status))
          throw new SparqlError(`SPARQL HTTP ${res.status}: ${detail}`, res.status);
        const retryAfter = Number(res.headers.get('retry-after'));
        if (Number.isFinite(retryAfter) && retryAfter > 0)
          waitMs = Math.min(retryAfter * 1000, MAX_BACKOFF_MS);
        lastError = new SparqlError(`SPARQL HTTP ${res.status}: ${detail}`, res.status);
      } catch (err) {
        // A non-retryable HTTP status is final; a network error or timeout is retried.
        if (err instanceof SparqlError) throw err;
        lastError = err;
      }
      if (attempt < this.retries) await this.sleep(waitMs);
    }
    throw lastError instanceof Error ? lastError : new SparqlError('SPARQL request failed', null);
  }
}
