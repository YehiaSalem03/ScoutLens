# ADR 0004: SSE for replay, NDJSON for Investigate

Status: accepted (2026-12-07).

## Context
Match replay is a one-way clock. Investigate streams steps of an agent run but needs a
question in a request body.

## Decision
- Replay: `GET /matches/:id/replay?from=<idx>&speed=<n>` over SSE (`@Sse()` with RxJS). The
  clock is per connection and stateless; pause, scrub and speed changes close the stream and
  reopen it with new params. `Last-Event-ID` is the event index, so `EventSource` resumes
  itself.
- Investigate: `POST /ai/investigate` returns NDJSON over a fetch stream, because
  `EventSource` cannot POST.
- The browser calls the API base URL directly (CORS allow-list); Next rewrites can buffer SSE.
  This changed later: the browser now calls `/api/*` on the web app, which rewrites to the API, and
  the streams are kept out of the web app's compression so the rewrite does not hold them back.

## Consequences
- No polling at 20x (about 20 events per second would need sub-second polling).
- Cost: connection cleanup. An abort must leave zero timers; tested with fake timers and
  Supertest, plus a stream registry and shutdown hooks.
- `REPLAY_ENABLED` can switch the feature off.
