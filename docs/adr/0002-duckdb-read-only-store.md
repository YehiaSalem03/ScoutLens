# ADR 0002: DuckDB as a read-only analytical store

Status: accepted (2026-12-07). Decisions D14, D21, D22.

## Context
The data is frozen and versioned (a 2015/16 snapshot), analytical (aggregations over about
1.2 GB of events) and served by one instance. There is no user data on the server.

## Decision
The pipeline builds Parquet and a DuckDB file offline. The API opens it **read-only**, one
connection per request, through `@duckdb/node-api` (the old `duckdb` package is
deprecated). Everything is pre-aggregated; event-level reads are per match or player.
In-memory LRU cache keyed by `data_version`, no Redis. Runtime images are `node:24-slim`
(glibc), not alpine, because DuckDB ships glibc binaries; `windows_arm64` is unsupported,
so development needs x64.

## Consequences
- No database server, no migrations at runtime, and `data_version` invalidates every cache
  and narration on redeploy.
- Small hosts (512 MB) work with `memory_limit=256MB`, `threads=2`; p95 is measured in
  Phase 6e.
- Writes (shortlist, dispositions) live in the browser, not the server.
