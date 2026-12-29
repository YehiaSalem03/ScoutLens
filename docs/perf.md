# Performance and accessibility

Measured on 2026-12-08 against the real `pl1516` database (644 players in the lineups,
561 player-seasons, 20 teams, 380 matches). Nothing here is a free-tier number: it is a local run, so treat it as the cost of the
code, not of a hosting plan. Re-run it on the deploy target before quoting a figure for that target.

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

Fixed after this run:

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
  Fixed later: it was 0.003 on 23 December.
- Lighthouse performance (as opposed to the audits above) was not scored; the tool used here
  excludes it.
- The doubled apostrophe in some names ("N''Golo Kante") is a source-data trap; it is visible in the UI until the pipeline normalises names.
  Fixed later for players who have a known name, which the screens show with one apostrophe
  ("N'Golo Kanté"). Two players in the lineups have no known name and still have the doubled one.

## Lighthouse performance, main against the redesign (2026-12-22)

Lighthouse 13.8, mobile preset (simulated throttling), production build (`next build`, `next start`)
against the real `pl1516` database with `AI_ENABLED=0`, on the same laptop. "main" is `main` on
17 December 2026, the last commit before the redesign; "redesign" is the finished redesign. Home
shows three runs, the other pages one.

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

Against the targets set for the redesign, on Home: accessibility 100 and CLS met; TBT
met on the median run (178 ms); performance (82 against 90) and LCP (3.05 s against 2.5 s) missed.
Main met both, so the redesign caused that. Compare's slow LCP is as old as main.

Treat single runs as rough. On a busy machine the same build scored 51 to 85 on Home.

## First-load JavaScript, main against the redesign (2026-12-18)

`next build` first-load chunks per route (`.next/diagnostics/route-bundle-stats.json`), each chunk
gzipped at level 9. "main" is `main` on 17 December 2026, the last commit before the redesign;
"branch" is the redesign partway through. Both built with the same Next, Node and lockfile resolution.

| Route | main (gzip) | branch (gzip) | Change |
|---|---|---|---|
| `/` | 332.2 KB | 408.5 KB | +76.3 KB |
| `/players/[id]` | 331.3 KB | 404.4 KB | +73.1 KB |
| `/compare` | 329.2 KB | 403.8 KB | +74.6 KB |
| `/matches` | 319.0 KB | 390.4 KB | +71.4 KB |
| `/teams` | 318.5 KB | 390.0 KB | +71.5 KB |

Measured the same way on the finished redesign (2026-12-22): `/` 413.6 KB (+81.4 on main),
`/players/[id]` 410.0 KB (+78.7), `/compare` 408.6 KB (+79.4), `/matches` 396.6 KB (+77.6),
`/teams` 396.5 KB (+78.0). The last polishing pass added 1 to 3 KB per route.

The budget for the redesign on Home was about 40 KB gzipped, so this is over it by
roughly 36 KB, and the growth is almost the same on every route, so it is shared code in the root
layout, not one page. Where it comes from, measured by bundling each library on its own:

| Piece | gzip |
|---|---|
| `motion` with `domAnimation` (added at the start of the redesign) | about 33 KB |
| `domMax` instead of `domAnimation` (added later, for the sliding bar and row slide) | about +16 KB |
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

At the time `next start` sent everything uncompressed (`compress: false`). Nothing in front of it
compressed either, so visitors got the same (fixed in the next section). Through a local gzip proxy first paint fell
to about 1 s, and five runs of Home scored 99, 99, 94, 77 and 77: the two low ones had an LCP of
4.9 s, so the target was not reliably met there either.

The cost: anything that animates in appears once the animation chunk has arrived, and a splash on a
slow connection may be cut short by its 2 s safety net.

## Speed work: compression, first paint, less script (2026-12-23)

Lighthouse 13.8, mobile preset, production build, real `pl1516` data, `AI_ENABLED=0`, one page at a
time on the same laptop. Every run is listed, in order. The median machine-speed
index was 2546 to 2892 before and 2884 to 2996 after, so the machine was at normal speed for both.

| Page | Runs | Performance before | Performance after | LCP before | LCP after |
|---|---|---|---|---|---|
| Home `/` | 7 | **81** (62, 80, 81, 86, 86, 66, 86) | **99** (98, 98, 99, 99, 99, 99, 99) | 3.65 s, worst 12.6 | 1.04 s, worst 1.25 |
| Player | 5 | **68** (63, 60, 94, 91, 68) | **100** (100, 98, 100, 100, 98) | 2.61 s, worst 11.6 | 0.87 s, worst 1.44 |
| Team | 5 | **95** (52, 95, 94, 98, 97) | **97** (91, 96, 97, 97, 98) | 1.31 s, worst 10.5 | 0.85 s, worst 1.28 |
| Replay | 5, then 7 | **100** (99, 100, 99, 100, 100) | **100** (100, 100, 100, 100, 100, 99, 100) | 1.46 s, worst 1.49 | 0.85 s, worst 0.86 |
| Compare | 3 | **88** (63, 88, 89) | **99** (98, 99, 99) | 2.90 s, worst 11.6 | 1.06 s, worst 1.59 |

| Page | TBT before (ms) | TBT after (ms) | CLS before, after | Downloaded before, after |
|---|---|---|---|---|
| Home | **107** (274, 116, 71, 107, 94, 192, 101) | **132** (152, 142, 143, 102, 110, 119, 132) | 0.003, 0.003 | 1992 KB, 596 KB |
| Player | **314** (314, 436, 109, 75, 1482) | **71** (52, 139, 66, 71, 171) | 0, 0 | 1761 KB, 616 KB |
| Team | **227** (870, 227, 259, 149, 191) | **185** (371, 214, 184, 185, 174) | 0.001, 0.003 | 1681 KB, 619 KB |
| Replay | **54** (103, 54, 54, 46, 63) | **74** (48, 69, 90, 73, 88, 116, 74) | 0, 0 | 1656 KB, 571 KB |
| Compare | **163** (326, 163, 68) | **128** (128, 128, 149) | 0, 0 | 1849 KB, 626 KB |

The replay page was measured twice after the work. In the first set (83, 99, 100, 99, 99) one run had
an LCP of 4.6 s and a CLS of 0.029, because that page did not have `HoldFirstPaint` yet. The table
shows the seven runs taken once it did.

Accessibility is 100 on every run, before and after. Home meets all five targets (performance 90,
accessibility 100, LCP 2.5 s, CLS 0.02, TBT 200 ms) on every one of its seven runs. The small rises in
TBT on Home and the replay are inside the spread of the runs. The team page is the one to watch: its
median is under 200 ms, but two of five runs were over.

### What each change did

- **Compression** (`compress: true`). The old setting assumed a proxy in front that compresses; no
  setup in [DEPLOY.md](DEPLOY.md) configures one, so everything went out raw. Home fell from 1992 KB to
  643 KB and, with the hold below, went from 85 to 99. This was the biggest gain. The replay is
  still not compressed (Nest sends `no-transform`, which Next respects) and neither are the chat's
  streams (`application/x-ndjson` is not a type it touches); `e2e/replay.spec.ts` checks the replay.
- **The headline in the first paint.** The largest paint is always the headline or the line under it.
  With a `loading.tsx`, React sends the skeleton first and swaps the page in on a later frame. When
  the headline missed the first paint by even one frame, Lighthouse charged every script to it: those
  are the 10 to 12 s runs above, and most likely the two 77s in the older gzip test. Home lost its `loading.tsx`.
  The player, team, compare and replay pages keep theirs and use `HoldFirstPaint`, which holds the
  first paint of a fresh load until the page is swapped in.
- **Less script on every page.** Scout Desk, the search palette and the shortcut sheet load on first
  use, the browser stores use `zod/mini`, and unused modules of `packages/shared` are dropped.
  Lighthouse on Home did not move (99 before and after this step); it is 47 KB less to download.

| Route | First-load JavaScript before (gzip) | after |
|---|---|---|
| `/` | 371.9 KB | 322.7 KB |
| `/players/[id]` | 363.1 KB | 356.3 KB |
| `/teams/[id]` | 363.7 KB | 356.8 KB |
| `/matches/[id]/replay` | 365.2 KB | 336.6 KB |
| `/compare` | 367.5 KB | 359.6 KB |
| `/shortlist` | 376.6 KB | 303.0 KB |
| `/squad-lab` | 372.6 KB | 327.0 KB |
| `/matches` | 349.6 KB | 263.3 KB |
| `/teams` | 349.4 KB | 285.4 KB |

The player, team and compare pages gained least because they draw the same charts Scout Desk does.

### What it cost, and what is still open

- Going back to Home shows no skeleton: the old page stays until Home is ready, about 160 ms from
  Teams or Matches and 210 ms from a player, with the API on the same machine.
- `HoldFirstPaint` narrows the race, it does not end it. With every API answer 250 ms late, the player
  and team pages still painted their skeleton first on most loads. Removing the skeleton is the
  only full fix found; that was done on Home only.
- The first use of chat or search on a slow connection waits for its script. Hovering, focusing or
  touching the button starts the download, and nothing typed meanwhile is lost.
- The splash and the hero play as before: the splash lasts 1.65 s on both builds. On a 9 Mbps
  connection it starts after 0.8 s instead of 2.0 s, at 1.6 Mbps after 3.2 s instead of 10.7 s. With
  no network in between (this laptop) it starts about 90 ms later than before.

### Adding a page without undoing this

1. **Get the main heading into the first paint.** Either have no `loading.tsx`, or render
   `<HoldFirstPaint />` in the route's `layout.tsx` (not in the page, not in `loading.tsx`). Do not use
   it on a page that streams slow parts in later.
2. **Load panels, dialogs and charts nobody sees at first on first use.** Copy `ChatPanelLoader` or
   `CommandPaletteLoader`: they keep the first click, the typed text and the focus. Do not import
   `ChatPanel` or `CommandPalette` directly from the shell.
3. **Use `zod/mini` in browser code** and import `lib/storage/zod-locale` beside it, or error lines
   lose their text. Full `zod` is for the server.
4. **Animate through `components/motion`**, never by importing Motion's features or `animate` directly.
5. **A new stream** must send `Cache-Control: no-transform` or be `application/x-ndjson`, or
   compression holds its messages back.
6. **Measure**, after `API_URL=http://localhost:3201 pnpm -C apps/web build`:

   ```
   node apps/web/scripts/baseline.mjs out.json --serve --only home --preset mobile --runs 5 --skip-axe
   node apps/web/scripts/first-load.mjs
   ```

   Keep `/` at or under 330 KB and every other route at or under 365 KB of first-load JavaScript
   (gzip). In Lighthouse look at every run, not only the median: one LCP far above the others means the
   heading missed the first paint. Save `out.json` outside the repository.

## Final check (2026-12-24)

Lighthouse 13.8, production build, real `pl1516` data, `AI_ENABLED=0`, one page at a time on the same
laptop. The machine-speed index was 2748 to 3033, so the machine was at normal speed.

Mobile preset, 5 runs each, every run listed. Accessibility is 100 on every run.

| Page | Performance | LCP | TBT (ms) | CLS | Downloaded |
|---|---|---|---|---|---|
| Home `/` | **99** (97, 99, 99, 98, 99) | 1.05 s, worst 1.41 | **145** (172, 130, 147, 145, 111) | worst 0.003 | 607 KB |
| Player | **99** (99, 100, 99, 99, 97) | 0.88 s, worst 1.39 | **121** (121, 59, 126, 118, 197) | worst 0 | 621 KB |
| Team | **98** (98, 98, 98, 98, 99) | 0.85 s, worst 1.30 | **163** (170, 163, 165, 160, 131) | worst 0.007 | 616 KB |
| Replay | **99** (99, 100, 100, 98, 99) | 0.84 s, worst 0.85 | **119** (131, 77, 56, 157, 119) | worst 0 | 575 KB |
| Compare | **98** (97, 99, 98, 99, 98) | 1.05 s, worst 1.55 | **150** (175, 79, 156, 132, 150) | worst 0 | 630 KB |
| Case study | **100** (100, 100, 99, 99, 100) | 0.81 s, worst 1.25 | **86** (63, 86, 101, 100, 84) | worst 0 | 550 KB |

On the desktop preset, 3 runs each, Home, Player and Team score 100 on performance and accessibility
in every run. Layout shift on the team page is 0.003.

One run on each of 13 pages (Home, player, report, similar, compare, teams, team, matches, replay,
squad lab, shortlist, how it works, case study) for the other categories: accessibility and best
practices are 100 on all. SEO is 100 on ten and 91 on three (player, player report, team). Those pages
write their description from the data, and Next sends it after the head to a normal browser. Bing,
LinkedIn and WhatsApp get it in the head (checked). Not changed.

| Route | First-load JavaScript (gzip) |
|---|---|
| `/` | 325.1 KB |
| `/compare` | 361.8 KB |
| `/teams/[id]` | 359.5 KB |
| `/players/[id]` | 359.1 KB |
| `/matches/[id]/replay` | 338.7 KB |
| `/how-it-works` | 333.2 KB |
| `/squad-lab` | 329.1 KB |
| `/shortlist` | 305.2 KB |
| `/players/[id]/report` | 298.6 KB |
| `/case-studies/would-scoutlens-have-found-them` | 295.1 KB |
| `/teams` | 287.7 KB |
| `/players/[id]/similar` | 274.2 KB |
| `/matches` | 265.4 KB |

Every route is inside its budget (330 KB for `/`, 365 KB for the rest).

### API latency

Measured with a Node script in place of autocannon, with the same connections and request counts, and
warm runs of 5 s. Latency in milliseconds.

Warm: the eight endpoints of the 8 December table had a p50 of 2.6 to 4.1 and a p99 of 6.1 to 7.9. The
new `/case-study` had a p50 of 6.7 and a p99 of 15.5.

Cold (every request a cache miss):

| Endpoint | req/s | p50 | p90 | p97.5 | p99 | max |
|---|---|---|---|---|---|---|
| `/players/:id/dashboard` | 34 | 106 | 161 | 185 | 192 | 207 |
| `/players/:id/pitch/shots` | 94 | 39 | 59 | 71 | 104 | 117 |
| `/players/:id/similar` | 84 | 42 | 69 | 102 | 113 | 210 |
| `/teams/:id/dashboard` | 62 | 43 | 98 | 110 | 117 | 117 |

No request failed. Search was not measured cold this time.

First requests are slower than on 8 December (dashboard p50 25 then, 106 now). The dashboard now runs
16 queries, none above 17 ms. Which additions cost what was not measured.

The shot map had a p50 of 118 ms (p99 214) earlier in this check, because it looked for each shot among
all events. It now looks among the shots only, with the same rows for all 550 players and 47
goalkeepers.

## The demo (2026-12-29)

Home with the demo against `main` from before it. Lighthouse 13.8, mobile preset, production builds,
real `pl1516` data, `AI_ENABLED=0`, the two builds turn about in the same hour against one API.
The machine-speed index was 2438 to 2803. Every run, in order:

| Home `/` | Performance | LCP | TBT (ms) | CLS |
|---|---|---|---|---|
| `main` | **99** (98, 99, 99, 99, 99) | 1.00 s, worst 1.40 | **113** (139, 113, 111, 125, 71) | worst 0.003 |
| With the demo | **97** (98, 97, 93, 99, 97) | 1.07 s, worst 1.07 | **178** (139, 178, 310, 147, 206) | worst 0.003 |

Accessibility is 100 and the largest paint is the headline in every run. Blocking time is higher with
the demo and two of its five runs were over 200 ms.

Lighthouse drives a headless browser, which the site does not ask, so the opening question was
checked apart: three first visits to each build at phone size with the processor four times slower,
watched for 12 s. The question opened on the demo build only. Layout shift was 0.0026 on both, all of
it before the question, and the largest paint was the headline on both (0.30 to 0.42 s): the card
never became it.

| Route | First-load JavaScript (gzip) `main` | With the demo | Budget |
|---|---|---|---|
| `/` | 328.0 KB | 329.2 KB | 330 KB |
| `/players/[id]` | 362.4 KB | 364.4 KB | 365 KB |
| `/compare` | 363.5 KB | 365.0 KB | 365 KB |
| `/teams/[id]` | 363.3 KB | 364.8 KB | 365 KB |

These routes have under 1 KB to spare (`/compare` none), so the next thing added to the shell or to
them has to load on demand.
