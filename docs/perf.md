# Performance and accessibility

Measured on 2026-12-08 against the real `pl1516` database (644 player-seasons, 20 teams, 380
matches). Nothing here is a free-tier number: it is a local run, so treat it as the cost of the
code, not of a hosting plan. Re-run it on the deploy target before quoting a figure for that target
(PLAN section 13 asks for the free-tier p95).

## API latency (autocannon)

Setup: production build of `apps/api` (`node dist/main.js`), `DATA_SCOPE=pl1516`, `AI_ENABLED=0`,
`RATE_LIMIT_DEFAULT_PER_MIN` raised so the throttler does not answer 429, a Windows 11 laptop, Node 24,
loopback, autocannon 8. Latency in milliseconds. The tool reports p50, p90, p97.5 and p99 but not
p95, so **p95 is bounded above by the p97.5 column**.

**Warm** (one URL, 10 connections, 8 s; after the first hit the response comes from the
`data_version`-keyed LRU):

| Endpoint | req/s | p50 | p90 | p97.5 | p99 | max | non-2xx |
|---|---|---|---|---|---|---|---|
| `/players/search?q=vardy` | 2653 | 3 | 7 | 10 | 11 | 29 | 0 |
| `/players/:id` | 2789 | 2 | 7 | 10 | 12 | 24 | 0 |
| `/players/:id/dashboard` | 2497 | 3 | 5 | 7 | 8 | 18 | 0 |
| `/players/:id/pitch/shots` | 2378 | 4 | 5 | 7 | 7 | 15 | 0 |
| `/players/:id/similar` | 2693 | 3 | 6 | 8 | 9 | 18 | 0 |
| `/compare?ids=a,b` | 2243 | 4 | 5 | 7 | 8 | 16 | 0 |
| `/teams?comp=2_27` | 2635 | 3 | 6 | 8 | 9 | 19 | 0 |
| `/teams/:id/dashboard` | 2554 | 3 | 6 | 8 | 9 | 18 | 0 |

**Cold** (every request a different URL, so every one is a cache miss and computes against DuckDB;
4 connections; 400 requests over 400 distinct players, 60 over the 20 teams x 3 windows):

| Endpoint | req/s | p50 | p90 | p97.5 | p99 | max | non-2xx |
|---|---|---|---|---|---|---|---|
| search (distinct queries) | 400 | 8 | 9 | 10 | 12 | 14 | 0 |
| `/players/:id/dashboard` | 133 | 25 | 30 | 39 | 41 | 43 | 0 |
| `/players/:id/pitch/shots` | 200 | 14 | 18 | 26 | 27 | 30 | 0 |
| `/players/:id/similar` | 133 | 25 | 31 | 38 | 44 | 52 | 0 |
| `/teams/:id/dashboard` | 60 | 28 | 34 | 38 | 42 | 42 | 0 |

Reading it: a cold dashboard costs about 25 to 40 ms and every repeat is 2 to 4 ms, so the cache,
not the query layer, is what a free tier needs to protect. The heaviest cold endpoints (player
dashboard, team dashboard, similar) all stay under 50 ms at p99 on this machine. No request failed
in any run. Not measured: the SSE replay (a long-lived stream, covered by the abort and timer-leak
tests instead), the AI endpoints (they wait on a model), and a cold DuckDB start.

Reproduce: build and start the API as above, then drive each URL with `autocannon -c 10 -d 8 <url>`;
for the cold runs vary the path per request with autocannon's `setupRequest`.

## Lighthouse (desktop unless stated)

Chrome DevTools Lighthouse against the production web build (`next start`) proxying to the API
above. Home, profile, compare, team, squad lab, shortlist and replay were audited.

| Page | Accessibility | Best practices | SEO |
|---|---|---|---|
| Home `/` | 100 | 96 | 100 |
| Profile `/players/:id` | 97 before, **100 after** | 96 before, **100 after** | 100 |
| Compare | 100 | 96 | 100 |
| Team `/teams/:id` | 100 | 96 before, **100 after** (mobile run) | 100 |
| Squad lab | 100 (one failing audit, fixed; see below) | 96 before, **100 after** | 100 |
| Shortlist | 100 | 96 | 100 |
| Replay | 100 | 96 | 100 |

The 96s were a single audit, `errors-in-console`: the browser asked for `/favicon.ico` and got a
404. Adding `apps/web/app/icon.svg` cleared it (profile, squad lab and team re-measured at 100; the other
pages share the same layout and were not re-run).

Fixed in this phase:

- **Profile form trend** and the generic bar/line card: Recharts' keyboard layer put a focusable
  element inside an `aria-hidden` chart wrapper (`aria-hidden-focus`). The charts already expose
  their data through the labelled figure and a screen-reader table, so the layer is switched off
  (`accessibilityLayer={false}`).
- **Squad lab formation slots**: the accessible name did not contain the visible text
  (`label-content-name-mismatch`, WCAG 2.5.3). The name now starts with the visible code and
  player, then names the slot kind ("GK Kasper Schmeichel, Goalkeeper slot"), and the visible spans
  are separated by a space so the visible text reads as words.

Known and left alone:

- **Cumulative layout shift 0.14 to 0.15 on the team page** (score 0.76 to 0.79, an agentic-browsing
  audit). The cards are fetched client-side and a skeleton is replaced by taller content. Fixing it
  means reserving per-card heights, which touches every card; it is not a minimal change.
- Lighthouse performance (as opposed to the audits above) was not scored; the tool used here
  excludes it.
- The doubled apostrophe in some names ("N''Golo Kante") is a source-data trap recorded in the
  phase 4a notes; it is visible in the UI until the pipeline normalises names.

## Lighthouse performance, main against the redesign (2026-12-22)

Lighthouse 13.8, mobile preset (simulated throttling), production build (`next build`, `next start`)
against the real `pl1516` database with `AI_ENABLED=0`, on the same laptop. "main" is `2c4cb20`;
"redesign" is `redesign/phase-6-polish`. Home shows three runs, the other pages one.

| Page | Perf main | Perf redesign | LCP redesign | TBT redesign | CLS redesign |
|---|---|---|---|---|---|
| Home `/` | 91, 93, 96 | 81, 82, 84 | 3.05 to 3.66 s | 105 to 284 ms | 0.003 |
| Home, desktop preset | | 99 | 0.60 s | 0 ms | 0.000 |
| Player profile | 85 | 95 | 2.00 s | 124 ms | 0.000 |
| Compare | 64 | 69 | 11.30 s | 132 ms | 0.000 |
| Teams | | 100 | 0.97 s | 55 ms | 0.000 |
| Team | 72 | 94 | 1.24 s | 259 ms | 0.007 |
| Matches | | 100 | 1.15 s | 60 ms | 0.000 |
| Replay | | 98 | 2.00 s | 38 ms | 0.000 |
| Squad lab | | 99 | 0.80 s | 139 ms | 0.000 |
| Shortlist | | 100 | 0.81 s | 53 ms | 0.000 |
| How it works | | 99 | 1.62 s | 45 ms | 0.000 |

Accessibility and best practices are 100 on every page above. SEO is 100 except the profile and
team pages (91, no meta description; the same on main).

Against the targets in the redesign plan (section 6), on Home: accessibility 100 and CLS met; TBT
met on the median run (178 ms); performance (82 against 90) and LCP (3.05 s against 2.5 s) missed.
Main met both, so the redesign caused that. Compare's slow LCP is as old as main.

Treat single runs as rough. On a busy machine the same build scored 51 to 85 on Home.

## First-load JavaScript, main against the redesign (2026-12-18)

`next build` first-load chunks per route (`.next/diagnostics/route-bundle-stats.json`), each chunk
gzipped at level 9. "main" is `2c4cb20`, the last commit before the redesign; "branch" is
`redesign/phase-3-player`. Both built with the same Next, Node and lockfile resolution.

| Route | main (gzip) | branch (gzip) | Change |
|---|---|---|---|
| `/` | 332.2 KB | 408.5 KB | +76.3 KB |
| `/players/[id]` | 331.3 KB | 404.4 KB | +73.1 KB |
| `/compare` | 329.2 KB | 403.8 KB | +74.6 KB |
| `/matches` | 319.0 KB | 390.4 KB | +71.4 KB |
| `/teams` | 318.5 KB | 390.0 KB | +71.5 KB |

Measured the same way on `redesign/phase-6-polish` (2026-12-22): `/` 413.6 KB (+81.4 on main),
`/players/[id]` 410.0 KB (+78.7), `/compare` 408.6 KB (+79.4), `/matches` 396.6 KB (+77.6),
`/teams` 396.5 KB (+78.0). The polish phase itself added 1 to 3 KB per route.

The plan (section 6) budgets about 40 KB gzipped for the redesign on Home, so this is over it by
roughly 36 KB, and the growth is almost the same on every route, so it is shared code in the root
layout, not one page. Where it comes from, measured by bundling each library on its own:

| Piece | gzip |
|---|---|
| `motion` with `domAnimation` (what Phase 0 added) | about 33 KB |
| `domMax` instead of `domAnimation` (Phase 2, for the sliding bar and row slide) | about +16 KB |
| `animate()`, `useInView` and the motion values the splash, hero, tickers and radar use | about +6 KB |
| `@number-flow/react` | about 6 KB (its chunk is 11.6 KB with its glue) |

So Motion alone is about 55 KB of the 76 KB. Options if the budget matters: load Motion's features
after hydration (`LazyMotion` takes an async `features` import, so the layout engine and animation
code leave the first load; elements that start hidden need their `data-reveal` fallback to stay
visible until it arrives), or drop layout animation and go back to `domAnimation` (-16 KB).

## Motion loaded after hydration (2026-12-22)

The last option above, plus loading the splash's `animate` on demand and tweening chart values
without it. Same measurement as above.

| Route | before (gzip) | after (gzip) | Against main |
|---|---|---|---|
| `/` | 413.6 KB | 368.3 KB | +36.1 KB |
| `/players/[id]` | 410.0 KB | 359.3 KB | +28.0 KB |
| `/compare` | 408.6 KB | 363.2 KB | +34.0 KB |
| `/matches` | 396.6 KB | 346.0 KB | +27.0 KB |
| `/teams` | 396.5 KB | 345.8 KB | +27.3 KB |

Home is inside the 40 KB budget. Lighthouse mobile on Home, at normal machine speed: performance
83 to 89 (81 to 84 before), LCP 2.90 s (3.05 before), TBT 92 to 259 ms. Still short of 90 and 2.5 s.

`next start` sends everything uncompressed (`compress: false`, for the replay stream), so these
runs are pessimistic. Through a local gzip proxy first paint fell to about 1 s, and five runs of
Home scored 99, 99, 94, 77 and 77: the two low ones had an LCP of 4.9 s, so the target is not
reliably met there either.

The cost: anything that animates in appears once the animation chunk has arrived, and a splash on a
slow connection may be cut short by its 2 s safety net.
