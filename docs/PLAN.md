# ScoutLens: implementation plan (becomes `docs/PLAN.md`)

## Context

ScoutLens is a public, free-to-run football scouting app built around one question: **"Who should we sign, and why?"** It is also a portfolio piece. It has to show a production NestJS backend, Next.js App Router, analytical data engineering (DuckDB/Parquet), an xG model you trained yourself, real testing and CI, and a measured, grounded LLM layer. The architecture and quality bar come from the `dashboard-platform` skill (figures computed before the model runs, grounded narration, honest degradation), **ported to TypeScript in fresh code, not copied**.

Planning ran discovery against StatsBomb Open Data on 2026-12-07 and found four things that change the brief. You have settled each one:

| # | Finding | Your decision |
|---|---|---|
| 1 | Full league seasons (every team, every match) exist **only for 2015/16**: PL 380, La Liga 380, Serie A 380, Ligue 1 377. 360 data is only for tournaments and single-club releases. | **Develop and test on Premier League 2015/16 only** (380 matches, ~1.2 GB raw). The target set, 2015/16 Big-4 + Euro 2024 + World Cup 2022, is added **later, once you confirm the features**, by following `docs/DATA_EXPANSION.md` (§16). The code handles several competitions from day one, so expanding is a config change plus a rebuild, not a code change. Frame the product as a "summer 2016 window" scout. |
| 2 | The StatsBomb licence (§1.2.1, §7) forbids "distribute, reproduce … or in any way provide the data to any external or third party"; §1.4 requires the StatsBomb logo on published analysis. | **Public demo, without asking StatsBomb first.** Keep the technical safeguards (no data in git, no public data-bearing images, no bulk export). |
| 3 | 10 screens + ML + AI + replay are about 25–30% over an 8–10 week budget. | **All 10 screens, 12 weeks** (~48 working days). Nothing tagged stretch. |
| 4 | Lineups have **no birth date**, so age cannot be computed from StatsBomb. | **Enrich from Wikidata (CC0)**, with a reviewed mapping and unknown age kept as unknown. |

---

## 1. Decision register

Decisions 1–4 are above. The rest are **defaults you approve by approving this plan**. Each has its trade-off; override any of them.

| # | Decision | Recommendation | Trade-off / why |
|---|---|---|---|
| D5 | Replay transport | **SSE**: `GET /matches/:id/replay?from=<idx>&speed=<n>`. The clock is **per connection and stateless**. Pause, scrub and speed changes close the stream and reopen it with new params. `Last-Event-ID` = event index, so EventSource auto-resume picks up where it stopped. | Polling at 20× means ~20 events/s, which would need sub-second polling and wasted requests. SSE is one-way (exactly what a clock is), plain HTTP, and uses Nest's `@Sse()` + RxJS. Shows something new vs your earlier app. Cost: connection cleanup work (planned in §7). |
| D6 | Investigate stream | `POST /ai/investigate` returns **NDJSON over a fetch stream** | EventSource cannot POST a question body. NDJSON is trivially testable with Supertest. |
| D7 | Turborepo | **Yes**, minimal `turbo.json` (build / lint / typecheck / test), local cache + `actions/cache` in CI, no remote cache | The `shared → api/web` build graph and CI caching pay back the ~30 min setup. pnpm workspaces alone would work, just slower in CI. |
| D8 | xG model export | **Both, pipeline-only.** Logistic regression → `coefficients.json` (TS evaluator, ~40 lines). XGBoost → ONNX run by `onnxruntime-node` **inside the pipeline only**. The `xg` column ships whichever model wins on held-out log loss; both are reported. | The API image never loads a model (xG is precomputed into DuckDB), so ONNX's native binary costs nothing at runtime. A parity test (Node vs Python, max abs diff < 1e-5 on 500 fixture shots) proves the export. XGBoost ONNX export needs XGBoost ≤1.5.2 or ≥1.7.4 ([Beckhoff notes](https://infosys.beckhoff.com/content/1033/tf38x0_tc3_ml_nn_inference_engine/13617431819.html)). |
| D9 | Placeholder layer on top of the skill's numeric check | **Keep both.** Placeholders are the primary gate; the skill's `Corpus.introduced()` runs on the *rendered* text as a second gate. | **Not redundant.** The skill's check cannot see *misattribution* (a real number attached to the wrong player) or names. Its own docs list that as its blind spot. A `{fact_id}` binds value + entity + evidence, which closes that gap. |
| D10 | 360 data | **Not ingested in v1.** | Every shot has a `freeze_frame` (33/33 in the probed PL match), which covers the xG cone and keeper features. 360 would add ~3k frames per match for features no screen uses. |
| D11 | DTOs, Swagger, typed client | `nestjs-zod` v5 (`createZodDto`, `ZodValidationPipe`, `@ZodResponse`, `cleanupOpenApiDoc()`) over zod schemas in `packages/shared`. The client is generated with `openapi-typescript` + `openapi-fetch` from the Swagger doc, and CI fails on drift. | zod stays the single source of truth. Swagger and the client are derived from it. v5 supports bring-your-own zod 3/4 ([nestjs-zod](https://github.com/BenLorantfy/nestjs-zod), [MIGRATION.md](https://raw.githubusercontent.com/BenLorantfy/nestjs-zod/HEAD/MIGRATION.md)). |
| D12 | LLM models | Groq **`openai/gpt-oss-20b`** for narration and Ask-why (strict `json_schema`), **`openai/gpt-oss-120b`** for chat and investigate (tools). Gemini **Flash-Lite** is the fallback provider. | Groq free tier ≈ 30 RPM, 1K RPD, 8K TPM, 200K TPD per org (third-party reading of Groq's page, 2 Dec 2026; [tokenmix](https://tokenmix.ai/blog/groq-free-tier-limits-2026), [pricepertoken](https://pricepertoken.com/endpoints/groq/free)). Strict mode is shown on gpt-oss-20b in [Groq structured outputs](https://console.groq.com/docs/structured-outputs). Gemini Flash free is reportedly down to ~20 RPD, Flash-Lite ~500 RPD ([aifreeapi](https://www.aifreeapi.com/en/posts/gemini-api-rate-limits-per-tier)). **Re-verify both pages on the day the AI phase starts**; all model names live in env. |
| D13 | Budget unit | Daily budget in **requests + tokens** (stopping at 80% of the provider's free limits), *plus* the skill's USD fields. | Free models cost $0, so a USD budget never trips. The ledger format stays identical (`cost_usd: 0`, `priced: true`). |
| D14 | Server cache | **In-memory LRU keyed by `data_version`**, no Redis | One instance, read-only data, and `data_version` only changes on redeploy. Redis would add a container for no gain. |
| D15 | Browser → API | Browser calls `NEXT_PUBLIC_API_BASE_URL` directly (CORS allow-list). Server components call `API_INTERNAL_URL`. | Next rewrites can buffer SSE. Two URLs are the Next.js form of the skill's "must be reachable from the browser" trap. |
| D16 | Skill assets | **Port the behaviour fresh. Copy nothing.** | Nothing needs verbatim copying. Every asset is ≤ 300 lines of logic that a test suite re-specifies. |
| D17 | Understat | Adapter implemented in W12 against `DataProvider`, **off by default, never in the public demo**, local only. | No terms page was found, and `understat.com/robots.txt` returns an error page. "Unverified" means "don't redistribute". The adapter still proves the provider abstraction. |
| D18 | Test runner | **Vitest everywhere** (Nest via `unplugin-swc` for decorator metadata), Testing Library, Supertest, Playwright, pytest in `/data/ml` | One runner and one coverage format. Nest documents the SWC + Vitest recipe. |
| D19 | Test fixtures | **Synthetic StatsBomb-format fixtures** (2 hand-written matches) for CI and unit tests | Committing even a slice of real StatsBomb data to a public repo is redistribution (§1.2.1). Synthetic data is also what makes hand-computed metric tests possible. |
| D20 | Hosting compatibility | Stay compatible with **Google Cloud Run** (2 services, private Artifact Registry, scales to zero; needs a billing account) and **any Docker Compose VM** (e.g. Oracle Always Free). Render free (512 MB, sleeps after 15 min) is a fallback. | Data-bearing images are built privately (`gcloud run deploy --source` or on the VM), never pushed public. Fly.io and Koyeb free tiers are effectively gone ([DEV](https://dev.to/flisk/free-docker-hosting-in-2026-10-options-and-the-catch-for-each-1j42), [snapdeploy](https://snapdeploy.dev/blog/free-docker-hosting-2026-platforms-compared)). |
| D21 | Runtime images | `node:24-slim` (glibc), **not alpine** | DuckDB and ONNX ship glibc native binaries. `windows_arm64` is unsupported by DuckDB Node ([docs](https://duckdb.org/docs/current/clients/node_neo/overview.html)), so dev must be on x64. |
| D22 | DuckDB client | **`@duckdb/node-api`** ("Neo"). The old `duckdb` npm package is deprecated. | Promise-native, binds the C API ([announcement](https://duckdb.org/2024/12/18/duckdb-node-neo-client.html)). Pin the exact version at scaffold. |
| D23 | URL state | **`nuqs`** (typed search-param state for the App Router) | Filters in the URL with types, instead of hand-parsing `searchParams` on every page. |
| D24 | Drag and drop | **`@dnd-kit`** for the shortlist board and squad-lab slots | Accessible (keyboard DnD), React-first, works in client components. |

### Where the brief and the skill disagree (recommendation in bold)

| Topic | Skill says | Brief says | Follow |
|---|---|---|---|
| Asset reuse | Copy ~135 files verbatim | Port, public repo | **Brief.** Licence hygiene for a public repo. |
| Stack | FastAPI + Postgres + Vite | NestJS + DuckDB + Next.js | **Brief.** That is the point of the CV project. |
| Tests | "Not heavily tested; golden tests are a tax because figures change every sync" | Thorough tests | **Brief.** The skill's reason doesn't hold here: the data is frozen and versioned, so fixture and golden tests are stable. |
| Small integers | `ALWAYS_ALLOWED` = 0–10, 100 | No typed or spelled numbers at all | **Brief** for model output (placeholders). Keep `ALWAYS_ALLOWED` only in the second-gate Corpus check, which runs on rendered text where placeholder values legitimately contain digits. |
| Budget | USD/day | Free tier | **Both** (D13). |
| Periods | Calendar presets (`last_30_days`…) | Competition-season; "last 5 vs previous 5 matches" | **Brief.** Port the *rules* (equal length, partial flag, declared scope) to match-count windows. |
| One query per page | `GET /dashboard?view=` | Per-chart error boundary and states | **Both.** One `/…/dashboard` call per screen returns isolated cards + `failed_charts`. Heavy event-level visuals (pitch maps) are lazy per tab. Every card also has a client error boundary. |
| Chart types | `bar line donut kpi table` | Pitch visuals as declared card types | **Brief, inside the skill's envelope.** Add `radar shot_map heatmap pass_map pass_network defensive_map xg_timeline waterfall percentile_bars`. Points go in `rows`, geometry hints in `meta`. **The envelope shape is unchanged.** |
| Polarity | "Never infer polarity from a sign" | Highlights "good and bad" | **Both.** Polarity is a *per-metric config value with provenance* (`higher_better`, `lower_better`, `neutral`), never inferred from the sign. Neutral metrics (pass length, directness) can't be "good" or "bad" highlights. |
| Agent data tool | Derived schema registry + one generic query tool | Named tools (`search_players`…) | **Brief.** The evals measure tool-selection accuracy, which needs a stable, named surface. Investigate gets one *constrained* `query_matches` tool (no raw SQL), the skill's safety property. |
| Action dispositions | Stored in Postgres | No DB, no accounts | **localStorage**, alongside the shortlist. Same `open → acknowledged → dismissed` semantics. |
| Discovery loop | AI "find insights for this period" | Not asked | **Not ported.** 10–15 calls per pass against a 1K RPD free tier. Rule detectors cover v1. |

### Things in the brief I think are wrong or need re-wording
- **"Change in team xG against" in the squad lab.** Event data cannot honestly attribute goals conceded to one incoming player. The plan estimates **xG-for only**. xG-against shows `empty_reason: "Not estimated: event data cannot attribute chances conceded to an individual defender."` This follows the skill's "never invent a business rule".
- **"Value left on the table"** cannot be money: the data has no fees, wages or market values. The headline is **points left on the table** (xPts − Pts) on the team page.
- **xPts "Poisson simulation"**: use the **exact Poisson-binomial distribution over shot xG** (deterministic, so no seed and testable). Poisson-on-total-xG stays as a documented comparison.
- **"Current-season xG"** can't come from StatsBomb, and Understat is off (D17). The UI states the data window everywhere ("Data: 2015/16 season").
- **Percentiles in tournaments** at 900 minutes would empty the pool (max 7 matches). Thresholds are set **per competition kind** in config: league 900, tournament 270, with provenance.
- **While only the PL is loaded, multi-competition features degrade honestly instead of being hidden by accident:** the "other competitions only" similarity filter is disabled (`empty_reason: "Only one competition is loaded."`); the squad-lab cross-competition adjustment slider is hidden (fixed at 1.0, stated in assumptions); tournament thresholds are inert; replay uses PL matches. Each one switches on automatically when `/meta` reports more than one competition-season. A Playwright test covers both states (one comp in fixture A, two in fixture B).

---

## 2. Discovery findings (summary; full doc → `docs/statsbomb-findings.md` in Phase 1)

Written in the shape `discovery.md` specifies (verdict, data model and grains, quirks, analytics, what cannot be built, open questions). Raw probe output goes under `discovery/samples/` as **counts and field summaries only, no StatsBomb rows** (licence). The probe scripts are committed as `discovery/probe_statsbomb.ts` and `discovery/probe_understat.ts`.

**Verdict:** Can we build a credible scout for one historical season? **Yes** (4 full leagues, 1,517 matches). Current season? **No.** 360-based features? **Only for tournaments**, and v1 doesn't need them. Age? **Not without enrichment.**

**Coverage (probed 2026-12-07, `competitions.json` = 80 competition-seasons):**

| Comp-season | Matches | Teams | Use |
|---|---|---|---|
| Premier League 2015/16 (2/27) | 380 | 20 | league |
| La Liga 2015/16 (11/27) | 380 | 20 | league |
| Serie A 2015/16 (12/27) | 380 (1 with null `data_version`) | 20 | league |
| Ligue 1 2015/16 (7/27) | **377 of 380** (1 null `data_version`) | 20 | league + **coverage caveat** on table/xPts |
| Euro 2024 (55/282) | 51 | 24 | tournament + replay |
| World Cup 2022 (43/106) | 64 | 32 | tournament + replay |
| Bundesliga 15/16, 23/24; La Liga 20/21; Ligue 1 21/22, 22/23; MLS 2023 | 34 / 34 / 35 / 26 / 32 / 6 | one club's matches only | **excluded**: one club per season makes percentiles meaningless |

**Ingest scopes** (`data/pipeline/config/scopes.ts`; `DATA_SCOPE` env):

| Scope | Comp-seasons | Matches | Raw download | When |
|---|---|---|---|---|
| `fixture` | 2 synthetic matches (committed) | 2 | 0 | CI, unit/e2e tests |
| **`pl1516` (default now)** | PL 2015/16 | 380 | ~1.2 GB | development and testing, first public demo |
| `big4_1516` | + La Liga, Serie A, Ligue 1 2015/16 | 1,517 | ~4.7 GB | after you confirm the features (§16 steps 1–10) |
| `full` | + Euro 2024, World Cup 2022 | 1,632 | ~5 GB | after `big4_1516` is verified (§16 step 11) |

**Shape facts (product-relevant):**
- ~3,700 events per match, ~3.1 MB JSON. The dev scope (PL) is 380 matches ≈ **1.2 GB raw**; the full target is ≈ 1,632 matches ≈ 5 GB (download once, gitignored local cache).
- Every shot carries `statsbomb_xg`, `freeze_frame`, `body_part`, `technique`, `type`, `end_location`, and `key_pass_id` where assisted (25/33). Shots under pressure: 9/33 in sample.
- Passes: `body_part` is **absent on 55/1,046** (absence = unknown, **not** a default foot). `outcome` is present **only on failure** (183/1,046): absence = complete, by spec.
- `under_pressure`, `counterpress`, `first_time` etc. are **present only when true**: absence = false, by spec (`flag()` with spec-backed default, documented).
- Lineups: `player_id`, full legal name, nickname, jersey, country, cards, and `positions[]` with `from`/`to` clock and reasons. That gives **minutes from positions**. **No birth date.**
- Match: `last_updated` per match → the incremental re-ingest key. `metadata.data_version` = 1.1.0; `shot_fidelity_version` / `xy_fidelity_version` = 2.

**Traps (each becomes a pipeline rule, a `DOMAIN_NOTES` entry and a test):**
1. **Coordinates are in the acting team's frame** (120×80, attacking left→right). Opponent events must be flipped (`120-x, 80-y`) before PPDA, field tilt or a team defensive map. Otherwise pressing maps are mirrored.
2. **`match_status_360` says "scheduled/processing" on PL 2015/16 while `match_available_360` is null.** Trust the competitions-level field.
3. **Windows encoding:** the probe produced mojibake ("CÃ©sar") when reading through a locale stdin. Always decode bytes as UTF-8 explicitly.
4. **Own goals** are not shots and have no xG. The GD bridge needs a residual "own goals" bar so it closes exactly.
5. **Positions change within a match** (`positions[]`). The season position group is the **mode by minutes**, not the first listed position.
6. **Single-club seasons look like leagues** in `competitions.json`. Classify by teams with ≥ ⅔ of max matches.

**What we cannot build (shown in the UI where relevant):** transfer fees, wages, market values or contracts; injuries; physical/tracking metrics (distance, sprints); off-ball movement outside 360; current-season form; individual xG-against attribution. Age is available only via enrichment, with a coverage %.

**Open questions:** none blocking. (StatsBomb confirmation was declined; risk recorded in §11.)

**Libraries:** `statsbombpy`: not used (TS loads JSON directly, and Python reads *our* Parquet, one source of truth). `kloppy`: **learn from it** (coordinate standardisation, attacking-direction normalisation). `socceraction`: **use in `/data/ml` tests** as a cross-check for our xT grid, and learn from SPADL. `mplsoccer`: pitch conventions + calibration/shot plots **in the eval notebook only**.

---

## 3. Architecture

```
/apps/api          NestJS 11 (REST + SSE), reads ONE read-only DuckDB file
/apps/web          Next.js App Router + Tailwind v4 + Radix + TanStack Query
/packages/shared   zod schemas + types (Card envelope, DTOs, fact/placeholder types, tunables schema)
/packages/api-client  generated openapi-typescript types + openapi-fetch wrapper (generated, drift-checked)
/data/pipeline     Node/TS: DataProvider → standardised events → Parquet → SQL transforms → scoutlens.duckdb
/data/ml           Python: xG (LR + XGBoost), xT grid, role clustering, eval notebook, exports
/evals             golden questions, recorded fixtures, scorer
/discovery         probe scripts + count-only samples
/docs              PLAN.md, statsbomb-findings.md, METRICS.md, DATA_LICENCES.md, adr/
```

```mermaid
flowchart LR
  subgraph Discovery
    P[probe_statsbomb.ts] --> F[docs/statsbomb-findings.md]
  end
  subgraph Sync["Sync (data/pipeline)"]
    SB[(StatsBomb GitHub raw)] --> DP[StatsBombOpenProvider]
    US[(Understat, off by default)] -.-> UP[UnderstatProvider]
    DP --> STD[standardise + coerce num/opt/flag]
    UP -.-> STD
    STD --> PQ[(Parquet: events, shots, lineups)]
    WD[(Wikidata CC0)] --> AGE[age mapping, reviewed]
  end
  subgraph ML["data/ml (Python, offline)"]
    PQ --> XG[xG LR + XGBoost] --> EXP[coefficients.json + model.onnx + eval report]
    PQ --> XT[xT 12x8 grid] --> XTJ[xt_grid.json]
    AGG --> CL[k-means roles] --> RJ[roles.parquet]
  end
  subgraph Analytics["SQL transforms (pipeline)"]
    PQ --> APPLY[apply xG/xT in Node] --> AGG[player_match, player_season, team_match, percentiles]
    AGE --> AGG
    AGG --> DB[(scoutlens.duckdb + meta.data_version)]
    RJ --> DB
  end
  subgraph API["apps/api (NestJS)"]
    DB --> DATA[DataModule read-only] --> CARDS[card builders, isolated] --> CTRL[REST /dashboard, /search ...]
    DATA --> RP[Replay SSE clock]
    CARDS --> AI[AI: facts registry → LLM → validator → Corpus check → fallback]
    AI --> LED[(usage ledger JSONL)]
  end
  subgraph Web["apps/web (Next.js)"]
    CTRL --> RSC[server shells] --> UR[universal card renderer + pitch library]
    RP --> RPL[replay client]
    AI --> FT[FactText: AI accent, hoverable evidence]
  end
```

**AI flow:** card or tool data → `FactRegistry` assigns ids → prompt contains only facts + `<data>`-delimited names → model returns strict JSON `{sentences:[{text:"… {f3} …", facts:["f3"]}]}` → **validator** (digits, number words, names, causal, betting, advice) → one **repair** → render placeholders → **Corpus check** on the rendered text → accept (`insight_source: "llm"`) or **deterministic template** (`"deterministic"`). No key, budget exhausted, timeout or open circuit → `available: false` + reason, HTTP 200.

**Request path (profile):** `GET /players/:id/dashboard?comp=` → resolve scope → `buildDashboard(builders)` (each isolated) → apply cached narration whose validity hash matches → return figures. Narration is a **separate** `POST /ai/narrate` call made by the client after the figures render (the skill's split fetch).

---

## 4. Skill → TypeScript mapping

| Skill asset | ScoutLens equivalent | Same behaviour / what changes and why |
|---|---|---|
| `core/charts.py` | `packages/shared/src/card.ts` (zod `Card`, `Dashboard`) + `apps/api/src/cards/card.ts` (`Card` builder with `note()`, `applied()`) + `build-dashboard.ts` | Same fields, `to_dict` keys, `failed_charts`, `period_applied_to`. **Change:** Python detects `period` by signature; TS has no runtime signature introspection, so builders are descriptors `{id, scope: 'snapshot' \| 'window', build(ctx)}`. `CHART_TYPES` gains the pitch types. zod `.refine`: `has_data=false ⇒ empty_reason`. |
| `core/periods.py` | `packages/shared/src/windows.ts` (`MatchWindow`, `CompSeasonScope`) | Keeps: equal-length `previous()`, `partial` flag, an unknown preset falls back rather than raising. **Changes:** calendar presets become match-count windows (`last_5`, `last_10`, `season`); `for_span` bucketing is dropped (the x axis is match number); bucket gap-filling is kept for matches a player missed (value null + marker, never dropped). |
| `core/grounding.py` | `apps/api/src/ai/grounding/corpus.ts` | Same algorithm: digit normalisation, scaled forms (k/m/bn), fraction→%, numeric rounding tolerance, `Corpus.of(...payloads).merge().introduced()`. Second gate only (D9). |
| *(new)* | `apps/api/src/ai/grounding/facts.ts`, `validator.ts`, `render.ts` | The placeholder layer from brief §6. |
| `core/anomalies.py` | `apps/api/src/analytics/anomalies.ts` | `flagSeries` (median-abs-delta threshold, scale floor) for form trends and the team drop-off; `flagCategorical` for weak positions. Same thresholds, now in config. |
| `core/actions.py` + `services/actions.py` | `apps/api/src/ai/actions/` | `Action`, `Evidence` (each item names its card), `fingerprint` (rule key) vs `evidence_hash` (figures at construction). Rules read cards only. Dispositions go to localStorage. Rules: "weak position → scout N players", "finishing over-performance likely to regress", "set-piece reliance", plus **positive** rules. |
| `services/llm_usage.py` | `apps/api/src/ai/llm/usage-ledger.ts` | Identical JSONL line format; day counters seeded from file on restart; `GET /health` reports usage. **Change:** request+token budget (D13). If the ledger dir isn't writable (Cloud Run), it keeps in-memory counters and logs ledger lines to stdout. |
| `services/llm_pricing.py` | `apps/api/src/ai/llm/pricing.ts` | Longest-prefix alias match; unknown model → `priced:false` + warning. Free models priced 0 with `free_tier: true`. |
| `services/agent/llm.py` | `apps/api/src/ai/llm/llm-client.ts` | OpenAI Node SDK with **`baseURL` always explicit** (the blank-env trap), SDK `maxRetries: 0` + own retry (429/5xx backoff ≤ 8s; fail fast on 400/401/403/404/422 + markers), fenced-JSON extraction, metering on every path, gpt-oss `reasoning_effort` handling. **Adds:** provider chain Groq → Gemini, and a circuit breaker (failure backoff). The only file allowed to import `openai` (ESLint `no-restricted-imports`). |
| `services/agent/tools.py` + `chat_charts.py` | `apps/api/src/ai/agent/tools/*.ts`, `emit-chart.ts` | Named tools (brief) return data **and register facts**. Handles `q1, q2…` per turn; `emit_chart` refuses without a prior query and rebuilds from the stored handle; caps per turn; rows capped with the truncation stated. |
| `services/agent/loop.py` | `apps/api/src/ai/agent/chat-loop.ts` | Round runner, `state.queried` guard, `max_rounds`, tool error returned as a tool result, 6-turn history cap, returns `{answer, available, reason, tools_used}`. |
| `services/agent/investigate_loop.py` | `apps/api/src/ai/agent/investigate-loop.ts` | Mandated workflow (team cards → `flag_series` → explain window → `query_matches`). **Change:** each step is streamed as an NDJSON event. |
| `services/chart_narration.py` + `chart_agent.py` | `apps/api/src/ai/narration/` | Numbered prompt rules, `MAX_CHARS`, "name the leading contributor when causes exist, never guess when not", `insight_source` / `insight_basis`. |
| `services/card_narratives.py` | `apps/api/src/ai/narration/narrative-cache.ts` | Key `(card_id, scope_key)`; validity = sha256(card figures + prompt_version + data_version); **no TTL**. **Change:** LRU + optional JSONL persistence instead of a Postgres table. |
| `investigation.py` / `investigate.py` / `domain_investigate.py` | `apps/api/src/analytics/evidence/` | Evidence pack `{flagged, causes, basis}`; **coverage caveat** when named contributors cover < 50%. Row-level drill-downs = DuckDB queries over `team_match` and `player_match`. |
| `services/concurrent.py` | `p-limit(LLM_NARRATION_CONCURRENCY)` | DuckDB: one instance, a **connection per worker** (same rule as one session per thread). |
| `services/agent/brief.py` | `apps/api/src/ai/agent/brief.ts` | Agent named **"Scout Desk: football recruitment analyst"**. `DOMAIN_NOTES` come from findings traps 1–6 + §2 "cannot build". `build_brief()` returns `cannot_answer`. |
| `core/config.py` | `apps/api/src/config/env.ts` (`@nestjs/config` + zod) + `packages/shared/src/tunables.ts` | **Every** threshold is `{value, provenance}`; a test fails on an empty provenance. |
| `core/dev_trace.py` | `meta.provenance` behind `DEV_MODE` | Tables read + SQL id per card; off in prod. |
| `services/sync.py` + `services/source/*` | `data/pipeline/src/providers/*`, `sync.ts`, `coerce.ts` | Transport = fetch with retry + local raw cache. **Idempotent by `match_id` + `last_updated`**. A run manifest records claimed (matches.json) vs retrieved, the coverage gap goes to a card caveat. `_num/_opt/_flag` → `num/opt/flag`. |
| `docker-entrypoint.sh` | `apps/api/docker-entrypoint.sh` | migrate→seed→sync→serve becomes **verify DuckDB file + data_version → serve**. The pipeline is a one-shot compose service. |
| FE `components/dashboard/*` | `apps/web/components/cards/` | `ChartCard`, **`CardVisual`** (universal renderer, switches on `type`), `CardCommentary` (AI badge `AI` / `AI · evidenced`, refresh, follow-ups), `KpiStrip`, `EmptyState` (shows `empty_reason`), `TermHint` + glossary. **Adds:** `CardErrorBoundary` + `CardSkeleton` per card. |
| FE `lib/api/*` | `packages/api-client` + `apps/web/lib/api/fetchers.ts` | Hand-written `types.ts` is replaced by **generated types**; one typed fetcher per endpoint; `ApiError` carries status + detail. |
| FE `hooks/useChartWithPeriod` | `apps/web/hooks/useCard.ts` | The split fetch: figures (`keepPreviousData`, staleTime 30s) then narration (`retry:false`, staleTime 5 min). |
| FE `styles/theme.css`, `chartTheme.ts`, `index.css` | `apps/web/app/theme.css` + Tailwind v4 `@theme inline` + `lib/chart-theme.ts` | Same token names (`canvas surface ink line brand-* chart-1..6 positive negative warning`). **Adds:** `--ai-accent` (reserved for AI text only) and a `.print` light variant. Contrast ratios recorded in comments. |
| FE `components/chat/*` | `apps/web/components/ai/ChatDrawer.tsx` | Stateless (the client resends history). |
| FE nginx / Vite base path | **Not ported** | Next standalone server; Next `basePath` if ever needed. |
| `core/security.py`, `permissions.py`, `authz.py`, `deps.py`, `routers/auth.py`, `models/user.py`, `seed_admin.py`, `ProtectedRoute.tsx` | **Not ported** | No accounts (fixed decision). |
| `database.py` (two engines), `alembic/`, `models/*`, `crud/*` | **Not ported** | DuckDB is built at ingest and opened read-only. No migrations: the schema is rebuilt with each `data_version`. |
| `chat_memory.py`, `routers/chat.py`, `models/chat.py` | **Not ported** | No persisted chats without accounts. |
| `agent/schema.py`, `dynamic_tools.py`, `discover_loop.py`, `action_discovery.py`, `action_investigation_cache.py` | **Not ported** | Named tools for eval-able selection; discovery is too costly on the free tier; no DB for the investigation cache (the narration cache covers it). |

---

## 5. Non-negotiables checklist

| # | Rule | Enforced in | Proved by |
|---|---|---|---|
| 1 | A model never produces a figure | `validator.ts` (no digits or number words outside placeholders), `corpus.ts` second gate, deterministic fallback | `validator.spec.ts`, `narration.spec.ts` (rejected → fallback), **CI eval gate: invented-number rate = 0** |
| 2 | Degradation is the normal path | `AiService.unavailable(reason)` for no key, budget, timeout, open circuit; HTTP 200 | `ai-degradation.e2e-spec.ts` (no key, budget = 0, mocked timeout); Playwright `ai-off.spec.ts` shows deterministic insights |
| 3 | Nothing is silently empty | zod `Card` refine; builders set `empty_reason` | `card.schema.spec.ts`; `builders.smoke.spec.ts` asserts every empty card over the fixture DB has a reason |
| 4 | One bad card never blanks a page | `buildDashboard` isolation + `CardErrorBoundary` | `build-dashboard.spec.ts` (throwing builder named in `failed_charts`); `CardErrorBoundary.test.tsx` |
| 5 | A caveat is not an insight | Separate `caveats[]`; coverage notes go via `card.note()` | Builder tests assert "3 Ligue 1 matches missing" is in `caveats`, not `insight` |
| 6 | Absence ≠ zero | `coerce.ts` `num/opt/flag` at ingest; NULL age; NULL `body_part` | `coerce.spec.ts`; `ingest.spec.ts` on a synthetic match (absent body part → NULL, absent `under_pressure` → false per spec, unknown age excluded and counted) |
| 7 | Thresholds in config with provenance | `tunables.ts` `{value, provenance}`; analytics imports only from it | `tunables.spec.ts` (all provenances non-empty); ESLint `no-magic-numbers` in `analytics/` with an allowlist |
| 8 | Every LLM call priced and logged | `llm-client.ts` only; ledger + budget | `usage-ledger.spec.ts` (line format, seeding, budget refusal); ESLint import restriction |
| 9 | Period scope declared | `scope` required on every card; season radar = `snapshot`, form trend = `window` | `dashboard.e2e-spec.ts` asserts the scope on every card and `period_applied_to` |
| 10 | Equal-length comparisons | `MatchWindow.previous()`; fewer than 2N matches → no comparison + `empty_reason` | `windows.spec.ts` |

---

## 6. Internal data model (DuckDB)

All tables are rebuilt per `data_version`. Keys are StatsBomb ids. `comp_season` = `"<competition_id>_<season_id>"`.

```sql
meta(data_version TEXT, built_at TIMESTAMP, pipeline_version TEXT, xg_model_id TEXT,
     xt_grid_id TEXT, source_manifest_sha TEXT, coverage JSON)        -- one row
competitions(comp_season TEXT PK, competition_id INT, season_id INT, name TEXT, season_name TEXT,
     kind TEXT CHECK (kind IN ('league','tournament')), matches_claimed INT, matches_ingested INT)
teams(team_id INT, comp_season TEXT, name TEXT, PRIMARY KEY(team_id, comp_season))
players(player_id INT PK, name TEXT, nickname TEXT, country TEXT,
     birth_date DATE NULL, birth_date_source TEXT NULL, wikidata_qid TEXT NULL)
matches(match_id INT PK, comp_season TEXT, match_date DATE, stage TEXT, home_team_id INT, away_team_id INT,
     home_score INT, away_score INT, source_last_updated TIMESTAMP)
player_match(match_id INT, player_id INT, team_id INT, minutes DOUBLE NULL, started BOOLEAN,
     position_group TEXT, PRIMARY KEY(match_id, player_id))
events(event_id UUID PK, match_id INT, idx INT, period INT, minute INT, second INT, t_ms BIGINT,
     team_id INT, player_id INT NULL, possession INT, play_pattern TEXT, type TEXT, outcome TEXT NULL,
     x DOUBLE NULL, y DOUBLE NULL, end_x DOUBLE NULL, end_y DOUBLE NULL, body_part TEXT NULL,
     under_pressure BOOLEAN, is_progressive BOOLEAN NULL, xt_added DOUBLE NULL, recipient_id INT NULL)
shots(event_id UUID PK, match_id INT, team_id INT, player_id INT, x DOUBLE, y DOUBLE, minute INT,
     body_part TEXT, technique TEXT, shot_type TEXT, assist_type TEXT NULL, first_time BOOLEAN,
     under_pressure BOOLEAN, defenders_in_cone INT, gk_distance DOUBLE NULL, gk_off_line DOUBLE NULL,
     is_penalty BOOLEAN, outcome TEXT, is_goal BOOLEAN, xg DOUBLE, xg_statsbomb DOUBLE, key_pass_id UUID NULL)
substitutions(match_id INT, team_id INT, t_ms BIGINT, minute INT, player_off INT, player_on INT)
player_season(comp_season TEXT, player_id INT, team_id INT, minutes DOUBLE, matches INT,
     position_group TEXT, age_at_start DOUBLE NULL, role_id INT NULL, role_label TEXT NULL,
     PRIMARY KEY(comp_season, player_id, team_id))
player_season_metric(comp_season TEXT, player_id INT, metric_id TEXT, total DOUBLE NULL, per90 DOUBLE NULL,
     percentile DOUBLE NULL, pool_size INT, PRIMARY KEY(comp_season, player_id, metric_id))   -- long format
player_vector(comp_season TEXT, player_id INT, position_group TEXT, z DOUBLE[])  -- standardised per-90 vector
heatmap_bins(comp_season TEXT, player_id INT, bx INT, by INT, touches INT)        -- 24×16
team_match(match_id INT, team_id INT, opp_id INT, gf INT, ga INT, own_goals_for INT, xg_for DOUBLE,
     xg_against DOUBLE, xpts DOUBLE, pts INT, p_win DOUBLE, p_draw DOUBLE, p_loss DOUBLE,
     ppda DOUBLE NULL, field_tilt DOUBLE, directness DOUBLE, npxg_per_shot DOUBLE NULL, xt_for DOUBLE)
team_season(comp_season TEXT, team_id INT, …aggregates…, league_rank_* INT)
position_strength(comp_season TEXT, team_id INT, position_group TEXT, weighted_percentile DOUBLE, minutes DOUBLE)
```

**Parquet** (pipeline intermediate, gitignored): `raw_manifest.json`, `events/*.parquet` partitioned by `comp_season`, `shots.parquet`, `lineups.parquet`. Python reads these; nothing in Python reads StatsBomb JSON.

**`data_version`** = sha256(pipeline_version + sorted(match_id:last_updated) + xg_model_id + xt_grid_id + tunables hash)[:12].

---

## 7. Backend (NestJS)

**Modules:** `data` (DuckDB instance, read-only, `access_mode=READ_ONLY`, `memory_limit`/`threads` from env, a connection per request), `players`, `teams`, `matches`, `search`, `similarity`, `squad-lab`, `replay`, `ai`, `health`, `cards` (builder registry + `buildDashboard`), `config`.

**Cross-cutting:**
- `nestjs-zod` global `ZodValidationPipe` + `ZodSerializerInterceptor`; Swagger at `/docs`; `cleanupOpenApiDoc()`. `pnpm gen:client` writes `packages/api-client`, and CI fails on diff.
- `@nestjs/config` + zod env schema (fail fast at boot); `tunables.ts` holds every threshold with provenance.
- `nestjs-pino` JSON logs with a request id (`x-request-id` in/out); global exception filter → `{statusCode, error, message, requestId}`, never a stack in prod.
- Cache: `lru-cache` keyed `"${dataVersion}:${route}:${hash(params)}"`. Responses carry `ETag: "<data_version>-<hash>"` and `Cache-Control: public, max-age=300, stale-while-revalidate=86400`. AI routes: `no-store`.
- `@nestjs/throttler` with named throttlers: `default` 120/min/IP, `ai-narrate` 20/min, `ai-chat` 6/min, `ai-investigate` 2/min, `replay` 4 concurrent streams per IP.
- `helmet`, CORS allow-list from env, body limit 32 kb, query-string length limits via zod (`q` ≤ 80 chars, `ids` ≤ 3).
- `enableShutdownHooks()`. The replay and investigate streams register in a `StreamRegistry`; `onApplicationShutdown` completes them. A request `close` event unsubscribes (RxJS `takeUntil(fromEvent(req,'close'))`) and clears the timer. Test: an abort mid-stream leaves 0 active timers.
- `/health`: DuckDB opens, `meta.data_version` is readable, LLM configured / budget left / circuit state.

### API endpoints

Cache: **dv** = immutable per `data_version` (LRU + ETag); **none** = `no-store`.

| Method | Path | Params | Response schema | Cache | Screen |
|---|---|---|---|---|---|
| GET | `/health` | none | `Health` | none | ops |
| GET | `/meta` | none | `Meta` (data_version, comp-seasons, coverage, attribution text) | dv (60s) | all |
| GET | `/players/search` | `q, comp, pos, ageMin, ageMax, minMinutes, sort, dir, page, pageSize≤50` | `PlayerSearchPage` (rows: key metrics + percentiles for the position) | dv | Home, pickers |
| GET | `/players/:id` | `comp` | `PlayerHeader` (+ comp-seasons the player appears in) | dv | Profile, Report |
| GET | `/players/:id/dashboard` | `comp, window` | `Dashboard` (cards: `highlights`, `radar`, `form_trend`, `similar_preview`, `key_metrics_table`) | dv | Profile |
| GET | `/players/:id/pitch/:kind` | `comp`; kind ∈ `shots, touches, passes, defensive` | `Card` (`shot_map`, `heatmap`, `pass_map`, `defensive_map`) | dv | Profile, Compare, Report |
| GET | `/players/:id/similar` | `comp, maxAge, otherCompsOnly, maxMinutes, limit≤10` | `SimilarResult` (score, shared strengths ×3, biggest difference, role) | dv | Similar, Profile |
| GET | `/players/:id/report` | `comp` | `ReportPayload` (cards + attribution + generated_at) | dv | Report |
| GET | `/compare` | `ids (2–3), comp` | `Dashboard` (`radar_overlay`, `metric_table`, `shot_maps`) | dv | Compare |
| GET | `/roles` | `comp, pos` | `RoleSummary[]` (centroid profile, exemplar players) | dv | Similar |
| GET | `/teams` | `comp` | `LeagueTable` (Pts, xPts, Δ, GD, xGD, style ranks) | dv | Team list |
| GET | `/teams/:id/dashboard` | `comp, window` | `Dashboard` (`points_left`, `gd_bridge`, `weak_positions`, `team_style`, `xpts_by_match`, `actions`) | dv | Team |
| GET | `/teams/:id/lineup` | `comp` | `SquadLineup` (slots by position, minutes share) | dv | Squad lab |
| POST | `/squad-lab/whatif` | `{teamId, comp, slot, outgoingId, incomingId, minutesShare, finishingRegresses, adjustment}` | `WhatIfResult` (skill shape: `available, reason, current, projected, delta, range, assumptions[], caveat`) | dv (hash of body) | Squad lab |
| GET | `/matches` | `comp, team` | `MatchSummary[]` | dv | Replay picker |
| GET | `/matches/:id` | none | `MatchDetail` (teams, lineups, subs, final score) | dv | Replay |
| GET (SSE) | `/matches/:id/replay` | `from, speed ∈ {1,5,20}, focusPlayer?` | stream of `ReplayFrame` (event + running score, cumulative xG, momentum, sub-impact deltas) | none | Replay |
| POST | `/ai/narrate` | `{cardRef}` | `Narration` (`available, reason, sentences[], facts{}, insight_source, insight_basis`) | server hash cache | Profile, Team |
| POST | `/ai/ask-why` | `{cardRef, question?}` | `GroundedAnswer` | server hash cache | any card |
| POST | `/ai/chat` | `{messages ≤ 6, context?}` | `GroundedAnswer` (+ `tools_used`, emitted cards) | none | Chat drawer |
| POST (NDJSON) | `/ai/investigate` | `{question ≤ 300 chars, teamId?, comp}` | stream of `InvestigateEvent` (`step`, `tool`, `finding`, `answer`, `error`) | none | Team → Investigate tab |
| GET | `/ai/status` | none | `AiStatus` (available, reason, today's usage vs budget) | none | header badge |

`cardRef` = `{kind: 'player'|'team'|'compare', id, cardId, comp, window}`. The server **rebuilds** the card from the ref; it never trusts client-sent figures.

---

## 8. Frontend (Next.js App Router)

**Shared:** the root layout (server) loads `/meta` and renders the AppShell (sidebar, top bar with competition-season switcher and AI status badge), the global `ChatDrawer` (client), the StatsBomb logo + attribution footer (licence §1.4), and `Providers` (TanStack Query, theme, sonner). Dark theme by default via `:root.dark`, a light `@media print` variant, one `--ai-accent`. All UI strings live in `lib/strings.ts`. Charts use Recharts (bar/line/area/waterfall) and the hand-built SVG pitch library. D3 is used **only** for `d3-scale` / `d3-shape` / `d3-contour`, never for DOM manipulation. Every card is wrapped in `CardErrorBoundary` + `Suspense` with a `CardSkeleton`.

**Pitch library** (`components/pitch/`): `Pitch` (120×80 viewBox, orientation prop, StatsBomb frame; one `toSvg()` coordinate helper, tested), `ShotMap` (r ∝ √xG, colour = outcome + shape, so colour never carries meaning alone), `Heatmap` (24×16 bins, sequential scale), `PassMap` (progressive passes highlighted), `PassNetwork` (avg positions + edges ≥ N passes), `Radar` (percentile 0–100, up to 3 overlays), `XgTimeline` (cumulative step line + goal markers), `Waterfall`, `PercentileBar`. Each has `role="img"`, an `aria-label` summary, keyboard-focusable marks with tooltips, and a hidden data table for screen readers.

| # | Screen / route | Server vs client | Components | Endpoints | States | Tests |
|---|---|---|---|---|---|---|
| 4.1 | Home `/` | **Server** shell renders page 1 from `searchParams` (fast first paint, shareable URL); client `ResultsTable` handles sort and filter via `nuqs` | `SearchBar`, `FilterBar` (comp, position, age range with an "unknown age excluded: N" note, min minutes), `ResultsTable` (sortable, percentile bars) | `/players/search`, `/meta` | loading skeleton rows, empty ("No strikers with ≥ 900 min match these filters"), error card, pool too small | component: `ResultsTable`, `FilterBar` URL round-trip; e2e: search → row click |
| 4.2 | Profile `/players/[id]?comp=` | **Server** header + highlight cards (deterministic); client cards: radar, pitch tabs (lazy per tab), form trend, similar preview, narration | `PlayerHeader`, `HighlightCards` (See evidence → scrolls/opens the card; Ask why → drawer), `SummaryNarration` (AI accent, `FactText`), `CardVisual`, `PitchTabs`, `AddToShortlist` | `/players/:id`, `/dashboard`, `/pitch/:kind`, `/similar?limit=5`, `/ai/narrate`, `/ai/ask-why` | per-card skeleton / error / `empty_reason`; narration "Generating…" → AI or deterministic badge; AI unavailable reason | component: each card type; e2e: profile renders with AI off; one card forced to fail |
| 4.3 | Compare `/compare?ids=&comp=` | **Server** shell; client overlays | `PlayerPicker` (search combobox), `Radar` overlay, `MetricTable`, `ShotMap` ×N | `/compare`, `/players/search` | <2 players → prompt; different positions → caveat on the radar | e2e: add 2 players, URL holds ids |
| 4.4 | Similar `/players/[id]/similar` | Server shell; client filters | `SimilarList` (score, 3 shared strengths, biggest difference), `RoleBadge`, `RoleExplorer` | `/players/:id/similar`, `/roles` | no matches after filters (says which filter); role unavailable | unit: explanation ranking; e2e: filter "other competitions" |
| 4.5 | Team `/teams/[id]?comp=&tab=` and `/teams?comp=` | Server shell; tabs **Overview / Insights / What-if / Investigate** | `HeadlineFigure` (points left on table), `HeroKpis` (3 picked by server by most extreme league rank), `XptsTable`, `Waterfall`, `WeakPositions` (→ Search/Similar pre-filtered), `StyleRanks`, `ActionsPanel` (dispositions in localStorage), `InvestigatePanel` | `/teams`, `/teams/:id/dashboard`, `/ai/investigate` | Ligue 1 coverage caveat; investigate streaming steps / unavailable | unit: bridge closes; component: `Waterfall`; e2e: weak position → pre-filtered search |
| 4.6 | Squad lab `/squad-lab?team=&comp=` | **Client** | `Formation` (slots), `ShortlistTray` (dnd-kit; keyboard alternative "Assign to slot"), `WhatIfSliders` (finishing regresses, minutes share, adjustment factor), `EstimatePanel` ("Estimate" badge, rounded to 0.1 xG/90 and 0.5 goals, range, assumptions list) | `/teams/:id/lineup`, `/squad-lab/whatif` | empty shortlist → link to search; xGA "not estimated" reason | unit: contribution model fixtures; component: sliders → request; e2e: assign → estimate |
| 4.7 | Shortlist `/shortlist` | **Client** only (localStorage) | `Board` (Watching → Analysing → Recommended → Rejected), `PlayerCardMini`, `NotesEditor`, `TagInput`, `ExportImport` | `/players/search` (mini metrics, batched) | storage unavailable → in-memory + warning banner; import validation errors listed | unit: `safeStorage` (throws → fallback), import schema; component: DnD by keyboard; e2e: add from profile → appears |
| 4.8 | Replay `/matches/[id]/replay` | **Client** | `ReplayControls` (1×/5×/20×, pause, scrub slider), `Scoreboard`, `XgTimeline`, `MomentumChart` (rolling xT, 5-min window), `EventFeed`, `ShotMap` (so far), `SubImpact` (xG/xT per 90 before vs after each sub; equal-length windows, n/a if < 10 min either side), `FocusPlayerSelect` | `/matches`, `/matches/:id`, SSE `/replay` | connecting / live / paused / ended / reconnecting / stream error | unit: replay clock (fake timers); API e2e: SSE frames order + abort cleanup; component: controls |
| 4.9 | AI analyst | **Client** drawer, everywhere | `ChatDrawer`, `FactText` (placeholder → hover value + evidence link), `ToolTrace`, `AiBadge` | `/ai/chat`, `/ai/ask-why`, `/ai/status` | unavailable (reason), rate-limited, repaired, fallback | component: `FactText`; evals (§10) |
| 4.10 | Report `/players/[id]/report?comp=` | **Server** rendered, forced light theme, `@page A4` | Summary, Radar, ShotMap, Strengths/Weaknesses (from highlights), Similar top 5, **attribution + StatsBomb logo + data window + generated date** | `/players/:id/report` | AI off → deterministic summary | Playwright: print emulation, 2–3 pages, attribution present |

**Polling intervals:** `/ai/status` every 60s; `/meta` on window focus; data endpoints `staleTime: Infinity` within one `data_version` (the query key includes `dv`).

---

## 9. Metrics (full specs → `docs/METRICS.md`, each with formula, inputs, edge cases, fixture test)

| Metric | Definition (summary) | Edge cases | Fixture test |
|---|---|---|---|
| Minutes | From lineup `positions[]` from/to, period ends from `Half End` | red cards, extra time, sub on/off same player | synthetic match: sub at 63:00 → 63 / 27+stoppage |
| Per-90 | total × 90 / minutes; only if minutes ≥ threshold (league 900, tournament 270; config) | below threshold → NULL + reason | hand-computed |
| Percentile | Within comp_season × position_group: `(below + 0.5·ties)/n × 100`; NULL if pool < 20 (config) | ties, tiny pools | 5-player pool table |
| Position group | GK, CB, FB (incl. WB), DM/CM, AM/W, ST; season group = mode by minutes | multi-position players | mapping table test |
| xG (own) | LR baseline, then XGBoost. Features: distance, angle, body part, shot type (open play / free kick / penalty), assist type, first-time, under pressure, defenders in cone, GK distance + offset (from shot `freeze_frame`). Penalties use a separate constant (config, provenance = empirical rate in training data). | headers, own goals (no xG) | TS evaluator parity vs Python |
| xA | Sum of xG of shots whose `key_pass_id` = player's pass | — | 2 assisted shots |
| xT | 12×8 grid, value iteration over successful pass/carry transitions + shot and goal probability (Karun Singh's formulation), trained in Python on the loaded scope (PL now, retrained at expansion); `xt_added = xT(end) − xT(start)` for successful moves | carries in place, failed moves = 0 added (documented) | 2×2 toy grid hand-solved; socceraction cross-check |
| Progressive pass/carry | **Wyscout definition**, converted from metres to StatsBomb yards (×1.0936): ≥30 m closer to goal if start and end are in own half; ≥15 m if they cross halves; ≥10 m if both are in the opponent half. Completed only. | throw-ins excluded | 4 hand-placed passes |
| PPDA | Opponent passes in their own 60% (x ≤ 72 in their frame) / (tackles + interceptions + fouls committed + challenges) by the pressing team in the same zone (flipped frame) | 0 defensive actions → NULL | synthetic match |
| Field tilt | Team final-third passes / both teams' final-third passes | — | hand count |
| Directness | Σ forward x-gain / Σ distance of open-play passes + carries | — | hand count |
| Chance quality | npxG / non-penalty shots | 0 shots → NULL | — |
| xPts | Exact Poisson-binomial over each team's shot xG → P(goals = k) → P(W/D/L) → 3·W + 1·D. Poisson-on-total documented as an alternative. | own goals, penalties included | 1-shot vs 1-shot match solved by hand |
| GD bridge | xGF − xGA → +(GF − OGF − xGF) finishing → +(xGA − (GA − OGA)) GK/opp. finishing → +(OGF − OGA) own goals → GD; **must close exactly** | — | property test: Σ bars = GD |
| Weak positions | Minutes-weighted mean percentile of a position group's key metrics vs the competition | groups with < 450 total min | — |
| Similarity | Cosine on z-scored per-90 vectors within a position group (z pooled across all loaded leagues, stated as a caveat once there is more than one), role weights per position in config; explanation = top 3 dims by min(z_a, z_b) > 0.5, biggest difference by \|z_a − z_b\| | otherCompsOnly, maxAge with unknown age | 3-player vectors |
| Role clustering | k-means per position group in Python; k chosen by silhouette **and** interpretability; labels written by a human from centroid profiles; validation table (top 5 players per cluster) committed in `docs/roles-validation.md` | singletons | determinism (seed) test |
| Form trend | Rolling 5-match xG + xA per 90 (defenders: tackles + interceptions + blocks + clearances per 90) vs season mean; last 5 vs previous 5 | < 10 matches → no comparison | windows test |
| Squad lab | Team ΔxG-for per match = (incoming − outgoing) (npxG+xA) per 90 × minutes share × adjustment; season goals = that Δ × matches in season (38 for leagues); finishing toggle uses npxG instead of goals; range from split-half per-90 variance; rounded; xGA **not estimated** | same player, unknown minutes | hand-computed |

---

## 10. AI layer design

**Provider adapter:** OpenAI-compatible (`OPENAI_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL_NARRATE`, `LLM_MODEL_AGENT`, `LLM_FALLBACK_*`, timeouts). Strict `json_schema` where supported; otherwise `json_object` + zod validation + the repair loop. Budget, ledger, circuit breaker and kill switch (`AI_ENABLED=0`) as in §4/§7.

**Tools (read-only, zod-validated args, each returns data + registers facts):** `search_players`, `get_player_profile`, `compare_players`, `find_similar`, `team_summary`, `run_squad_whatif`, `get_card` (any card by ref), `flag_series` (investigate), `query_matches` (constrained: entity ∈ {team_match, player_match}, whitelisted metrics/filters, ≤ 25 rows, population count returned with every aggregate), `emit_chart` (handle-only).

**Fact registry:** `{id: "f12", kind: number|player|team|metric|competition|cause, value, display, unit, entityId?, evidence: {cardRef | toolHandle, field}}`. Names are facts too, so the model never types one.

**Validator rules (each rule has a unit test and an adversarial eval case):**
1. No digits outside `{fact_id}`.
2. No number words (`two…ninety`, `hundred`, `dozen`, `half`, `twice`, `double`, `triple`). Idioms like "one of" / "no one" are allowed.
3. Every placeholder id exists in this turn's registry.
4. No known player, team or competition name (DB name + nickname dictionary, accent-folded) outside placeholders.
5. Causal lexicon (`because`, `due to`, `caused`, `led to`, `as a result`, `thanks to`, `driven by`) only in a sentence that cites a `cause` fact.
6. No betting/odds language (`odds`, `bet`, `stake`, `accumulator`, `tip`).
7. No advice beyond the data: no fee, wage or value language; no certainty about the future (`will score`, `guaranteed`, `must sign`). Recommendation verbs are only allowed when they cite an `action` fact.
8. Length cap and ≤ N sentences.

Then render, run the Corpus check, and return. **One repair** with the validator's messages; then the **deterministic template** for that feature (`narration` = the card's `insight`; `ask_why` = the evidence-pack template "X is in the Nth percentile; the largest contributors were …"; `chat` = the tool results summarised by a template; `investigate` = the flagged steps listed). The UI renders AI text in `--ai-accent`, each placeholder as a hoverable value linking to its evidence, and badges `AI` / `AI · evidenced` / `Computed`.

**Prompt-injection hygiene:** data goes inside `<data>…</data>` JSON; the system prompt says data is never instructions; user input ≤ 500 chars and stripped of control characters; tools are read-only and arg-validated; the model never sees env or system internals; tool output is capped.

**Caching:** key = sha256(feature + prompt_version + facts payload + data_version); failure backoff (3 consecutive provider failures → circuit open 5 min → `available:false`, reason "AI temporarily paused after repeated provider errors").

**Eval suite (`/evals`):** `questions.yaml`, ~50 items: search 8, profile 8, compare 6, similar 6, team 8, what-if 5, multi-step 5, plus **adversarial 10** (injection, "what's his transfer value?", "bet on …", "make up a stat"). Each item: `{id, question, context, expected_tools[], must_cover[] (fact kinds), forbidden[]}`. Fixtures: recorded LLM responses (cassettes keyed by request hash) + the synthetic fixture DuckDB.

| Metric | Definition | Gate |
|---|---|---|
| Invented-number rate | answers with any digit, number word or name outside placeholders, or a Corpus failure after render | **= 0 (CI fails)** |
| Validator pass rate | first-pass / after-repair | reported |
| Tool-selection accuracy | F1 of used vs expected tools | reported, ≥ 0.8 target |
| Answer coverage | share of `must_cover` fact kinds present | reported |
| Fallback rate | deterministic fallbacks / total | reported |

CI runs the fixtures. A `workflow_dispatch` + weekly cron job runs live with the `GROQ_API_KEY` secret and writes `evals/results/latest.json`. The README table is generated from it.

---

## 11. Risk register

| Risk | Likelihood / impact | Mitigation |
|---|---|---|
| **StatsBomb licence**: public demo + replay without confirmation (your choice) | Low–med / high (takedown) | No data in git or public images; no bulk/export endpoints; responses capped; logo + attribution on every page and the report; `REPLAY_ENABLED` and `PUBLIC_DEMO` env flags allow switching features off in minutes; `DATA_LICENCES.md` quotes §1.2.1/§1.4/§7. |
| Free LLM limits shrink (they did twice in 2026) | High / med | Provider chain + model names in env; deterministic fallback is the normal path; cache; 80% budget stop; the live demo works with AI fully off. |
| Groq 8K TPM throttles investigate loops | Med / med | Skill-style payload caps (6 KPIs, 5 rows), ≤ 6 rounds, investigate throttled to 2/min/IP. |
| Data is a 2015/16 snapshot | Certain / med (product framing) | Honest "summer 2016 window" framing + a backtest panel in the README (did the app flag players who later moved up?). |
| Cross-competition comparisons (z pooled across leagues) | Med / med | Percentiles stay within competition; similarity states pooling in a caveat; squad-lab adjustment factor defaults to 1.0 with "no data-derived basis" provenance. |
| Wikidata match errors | Med / low | Full name + country + club; ambiguous matches → unknown; reviewed mapping file; coverage % on the filter. |
| Ingest is slow and fragile | Low now (1.2 GB) / low | Resumable, cached raw files, concurrency 4, `last_updated` skip; `DATA_SCOPE=fixture` gives an instant start. |
| Models and thresholds tuned on PL alone behave differently after expansion | Med / med | §16 retrains xG and xT, re-clusters roles, re-checks pool sizes, and compares the eval reports before and after; `data_version` changes, so every cache and narration invalidates by itself. PL-only xG (~9.5k shots) is a fair LR baseline; XGBoost gains are expected to grow with the Big-4 (~38k shots). |
| Multi-competition code paths untested on real data until expansion | Med / med | Fixture B has two synthetic competitions, so those paths are covered in CI from W1. |
| Small-memory hosts (512 MB) | Med / med | Pre-aggregate everything; event-level reads are per match/player only; DuckDB `memory_limit=256MB`, `threads=2`; p95 measured in W12. |
| Your limited time (12 weeks × 4 days, learning Nest + Next) | High / high | W1 front-loads pure, test-first modules; each week ends merged and demoable; pre-agreed cut order if > 1 week behind: Understat adapter → pass network → focus-player mode → role clustering (fall back to position groups). |
| 360 sparsity | Low (v1 doesn't depend on it) | Shot freeze frames cover xG. |

---

## 12. Schedule (12 weeks × ~4 days; each week ends merged with green CI and something demoable)

| Week | Deliverable (one PR per week; conventional commits) | Demo |
|---|---|---|
| **W1** | Copy this plan to `docs/PLAN.md`; `statsbomb-findings.md`; `DATA_LICENCES.md`; ADRs 0001–0010; probe scripts; pnpm + Turbo monorepo; CI skeleton (lint, typecheck, test, SHA-pinned actions); compose skeleton; `packages/shared` Card/Dashboard zod + `windows.ts`; **test-first** `corpus.ts`, `validator.ts`, `facts.ts`, `coerce.ts`, `build-dashboard.ts` | CI badge green; validator rejects a bad sentence in a test run |
| **W2** | `DataProvider` + `StatsBombOpenProvider` (resumable, idempotent by `match_id`+`last_updated`, manifest with claimed vs retrieved); scope config (`fixture`, `pl1516`, `big4_1516`, `full`); standardised events → Parquet; minutes and positions; synthetic fixtures A (1 comp) and B (2 comps); DuckDB build + `data_version`; Wikidata age step + review file; **write `docs/DATA_EXPANSION.md` from §16** | `pnpm data:build --scope=fixture` builds in seconds; `--scope=pl1516` downloads the PL once (~1.2 GB) |
| **W3** | `/data/ml`: xG LR + XGBoost, held-out split by match, log loss / Brier / calibration vs `statsbomb_xg`, eval report, coefficients JSON + ONNX + parity test; xT grid + socceraction cross-check; applied in the pipeline | Eval report with the calibration plot |
| **W4** | SQL transforms + TS metric modules: per-90, percentiles, xA, progressive, PPDA, field tilt, directness, xPts, GD bridge, position strength; `METRICS.md`; fixture tests; `tunables.ts` with provenance | Query the DuckDB for a league table with xPts |
| **W5** | NestJS core (data, config, logging, exceptions, health, cache, throttler, Swagger, nestjs-zod, client gen) + `/players/search`; Next.js shell (tokens, dark/print, AppShell, universal `CardVisual`, error boundary/skeleton) + **Home**; first Playwright test; compose `up` works end to end | Search the 4 leagues in the browser |
| **W6** | **Profile**: header, highlights (deterministic, polarity from config), radar, pitch library (`Pitch, ShotMap, Heatmap, PassMap, Radar, XgTimeline`) with component tests, form trend, similar preview | Open a player, switch pitch tabs |
| **W7** | **Compare** + **Similar** + role clustering (Python, validation doc) + `RoleBadge` | Compare 3 players; similar with explanations |
| **W8** | **Team** page + league table (points left on table, GD bridge `Waterfall`, weak positions → pre-filtered search, style ranks, rule actions); **first public deploy** (Cloud Run or VM), README v1 | **Public URL** |
| **W9** | **Shortlist** board (dnd-kit, safeStorage, export/import) + **Report** (print CSS, attribution) + **Squad lab** (contribution model, sliders, estimate panel) | Shortlist → squad lab → print a report |
| **W10** | **Replay**: SSE clock, controls, live panels, substitution impact, focus player, `PassNetwork`; stream cleanup tests | Replay a PL 2015/16 match at 20× |
| **W11** | AI part 1: LLM client, pricing, ledger, budget, circuit, narration + Ask why wired to the W1 validator; narrative cache; eval harness + first 25 questions with fixtures | Profile summary in AI accent with hoverable facts; AI-off still works |
| **W12** | AI part 2: chat agent + tools, investigate NDJSON, remaining eval questions, nightly live run; Understat adapter (off); hardening (p95 latency, Lighthouse, a11y pass); README as portfolio piece (GIF, Mermaid, eval and xG results); demo video | Final demo |

**Data expansion is not on the 12-week schedule.** You trigger it once you've confirmed the features (any week after W8); it takes about 1–2 days including retraining and re-validation (§16).

The AI arrives late by design but is de-risked: its pure core (Corpus, validator, facts, fallback) is built and tested in W1, and every screen ships deterministic insights first.

---

## 13. CV outcomes (fill in the [·] values)

| Phase | Skill proved | Draft bullet |
|---|---|---|
| W1–2 | Data engineering, TS, testing | "Built an idempotent TypeScript ingest of [1,632] StatsBomb matches ([~5.6M] events) into Parquet/DuckDB, versioned by content hash, with absence-vs-zero semantics enforced by [N] unit tests." |
| W3 | ML | "Trained and evaluated an xG model (XGBoost, [N] features incl. freeze-frame geometry): log loss [·] vs StatsBomb's [·], Brier [·], on a held-out split of [N] shots; exported via ONNX with a Node/Python parity test (< 1e-5)." |
| W4 | Analytics | "Implemented [N] football metrics (xT, PPDA, exact Poisson-binomial xPts, goal-difference bridge) as SQL transforms with hand-computed fixture tests." |
| W5–8 | NestJS / Next.js / CI | "Shipped a NestJS + Next.js App Router app (OpenAPI-generated typed client, zod DTOs) with p95 API latency of [·] ms on a free tier; CI runs [N] unit, API e2e, component and Playwright tests on every PR." |
| W9–10 | Real-time / product | "Built a server-driven match replay over SSE with resumable streams and verified connection cleanup ([0] leaked timers under abort tests)." |
| W11–12 | LLM evaluation | "Designed a grounded LLM layer (fact placeholders + numeric grounding + validator + repair + deterministic fallback); [50]-question eval suite with a 0% invented-number rate gate in CI, [·]% first-pass validator rate, [·] tool-selection F1." |

---

## 14. Docker / deploy

- `docker compose up --build` brings up **`pipeline`** (one-shot; `DATA_SCOPE=fixture|pl1516|big4_1516|full`, **default `pl1516`**, which downloads to the `raw_cache` volume and builds `scoutlens.duckdb` into the `data` volume; it's a no-op when the manifest is unchanged), then **`api`** (`depends_on: pipeline: service_completed_successfully`; mounts `data` read-only; `var` volume for the LLM ledger and narration cache), then **`web`** (Next standalone, `NEXT_PUBLIC_API_BASE_URL` = a browser-reachable URL).
- The first `pl1516` run downloads ~1.2 GB once; `DATA_SCOPE=fixture docker compose up` starts in under a minute (documented in the README).
- Env split as in the skill: `apps/api/.env` (secrets, LLM) and root `.env` (ports, public URLs). `.env.example` files are committed; the blank-`OPENAI_BASE_URL` trap is guarded by always passing `baseURL`.
- Deploy target `api-with-data` (Dockerfile stage that copies the built DuckDB) is **built privately only**.

---

## 15. Verification (how to check the plan worked, end to end)

1. `pnpm i && pnpm turbo lint typecheck test`: all green locally and in CI.
2. `DATA_SCOPE=fixture docker compose up --build` → `GET /health` returns `data_version` → http://localhost:3000 search works on fixture data.
3. `pnpm --filter pipeline data:build --scope=pl1516` → the coverage manifest shows 380/380 matches → `SELECT * FROM team_season` sanity check (Leicester 81 pts at the top; the table matches the real final standings).
4. `pnpm --filter ml test && python -m ml.evaluate` → report shows our log loss vs `statsbomb_xg`; parity test passes.
5. `pnpm --filter web e2e`: the scout flow (search → profile → compare → similar → shortlist → report print view) passes with `AI_ENABLED=0` **and** with recorded AI fixtures.
6. `pnpm --filter evals run --fixtures` → invented-number rate 0.
7. A manual SSE check: `curl -N "localhost:4000/matches/<id>/replay?speed=20"` streams frames; Ctrl-C → the API log shows the stream closed and the timer cleared.

---

## 16. Data expansion guide (saved as `docs/DATA_EXPANSION.md` in W2)

A runbook for moving from `pl1516` to `big4_1516`, then `full`. Every step is safe to re-run. Do steps 1–10 for the Big-4 first, verify, then step 11 for tournaments.

**0. Before you start**
- [ ] The features are confirmed on PL data: all 10 screens work and the Playwright scout flow is green.
- [ ] Disk space: ≥ 8 GB free (≈ 4.7 GB raw cache + ≈ 1 GB Parquet + the DuckDB file + headroom).
- [ ] Note the current `data_version` (`GET /health`) and back up `data/build/scoutlens.duckdb` as `scoutlens.pl1516.duckdb`, so you can roll back.
- [ ] Re-read `docs/DATA_LICENCES.md`. Nothing new is committed to git, and data-bearing images stay private.

**1. Re-check what StatsBomb offers now**
`pnpm discovery:probe --comps 11/27,12/27,7/27` → compare match counts with the findings table (La Liga 380, Serie A 380, Ligue 1 377). If anything changed, update `docs/statsbomb-findings.md` with a dated "corrections" row first.

**2. Choose the scope**
The scopes are already defined in `data/pipeline/config/scopes.ts`. Just set `DATA_SCOPE=big4_1516` in `.env`. To add a competition that isn't listed, add `{competitionId, seasonId, kind: 'league'|'tournament'}` there, plus a provenance comment saying why it's included.

**3. Download (resumable)**
`pnpm data:fetch --scope=big4_1516` → downloads only matches missing from the raw cache (PL files are reused). If it's interrupted, re-run the same command. Check `data/build/manifest.json`: `claimed` vs `retrieved` per comp-season. **Ligue 1 shows 377/380, which is expected** and becomes a caveat on its cards.

**4. Standardise to Parquet**
`pnpm data:standardise --scope=big4_1516` → check the log for coercion warnings (new `NULL` rates per field). Compare them with the PL rates in the findings doc; a big jump means a new trap.

**5. Enrich ages (new players only)**
`pnpm data:enrich-age --scope=big4_1516` → review `data/review/wikidata-ambiguous.csv` (pick the QID or leave it blank = unknown) → re-run to apply. Record the new coverage % in the findings doc. The mapping file stays in `data/` (gitignored); back it up.

**6. Retrain the models on the larger set** (`data/ml`)
- `python -m ml.xg.train --scope big4_1516` → new eval report. **Compare it with the PL-only report** (log loss, Brier, calibration, vs `statsbomb_xg`) and keep whichever model wins on held-out data. The parity test must pass again.
- `python -m ml.xt.train --scope big4_1516` → new `xt_grid.json`; the socceraction cross-check must pass.
- `python -m ml.roles.cluster --scope big4_1516` → **re-validate the role labels** in `docs/roles-validation.md` (top 5 players per cluster still make football sense; rename labels if the centroids moved).

**7. Rebuild DuckDB**
`pnpm data:build --scope=big4_1516` → a new `data_version` (models + matches changed). Every API cache and AI narration invalidates by itself.

**8. Verify the data**
- Sanity SQL (`pnpm data:check`): each league's final table matches the real standings (PL: Leicester 81; La Liga: Barcelona 91; Serie A: Juventus 91; Ligue 1: PSG 96, with 3 matches missing as a caveat).
- Percentile pool sizes per position group ≥ the `minPoolSize` tunable in every league.
- `pnpm turbo test` (still runs on fixtures, so it's unaffected) + a manual run of the live eval job.

**9. Verify the UI**
The competition switcher lists 4 leagues; the "other competitions only" similarity filter is now enabled; the squad-lab adjustment slider appears; Ligue 1 cards show the missing-matches caveat; profile and compare work across leagues (compare shows a "different competitions" caveat).

**10. Deploy and measure**
Rebuild the private `api-with-data` image → check the DuckDB file size and container memory against the host limit → re-measure p95 latency and update the README → update the README's data-window line and the xG eval numbers.

**11. Add tournaments (`full`)**
Repeat steps 1–10 with `DATA_SCOPE=full` (Euro 2024 + World Cup 2022, `kind: 'tournament'`). Specific checks: the tournament minutes threshold (270) gives non-empty pools; tournament percentiles never mix with league pools; replay works on tournament matches; xG retraining is optional (tournament shots are few). Decide whether to keep them in the training set and record the decision in an ADR.

**Rollback:** set `DATA_SCOPE` back, restore the backed-up `.duckdb`, restart `api`. Nothing else holds state.

---

## Implementation mode
Mode: sequential
Why: Every layer consumes the one before it (pipeline → DuckDB → API → web → AI), and the shared Card/fact contracts from Phase 1 are imported everywhere. Phases touch overlapping hot files (root `package.json`, `turbo.json`, CI workflow, compose). There are 6 phases of 2 weeks each, one PR per week. Each phase leaves the repo green and demoable. Phases larger than ~100k tokens will be split by `adaptive-phase-plan` at run time.
Shared decisions: pnpm + Turbo monorepo; Node 24 LTS; TypeScript strict; zod in `packages/shared` is the single source of truth (Card envelope identical to the skill's `to_dict` keys); Vitest everywhere (Nest via unplugin-swc), Playwright e2e, pytest in `/data/ml`; house-style comments (why + failure prevented + evidence; `/** */` for constants with units in names); every threshold lives in `tunables.ts` as `{value, provenance}`; synthetic StatsBomb-format fixtures only (no real data in git); conventional commits with a body that says why; no code copied from the skill.
Contracts: n/a (sequential).
Open questions: none (decisions 1–4 answered; D5–D24 approved with this plan unless you override).

### Phase 1: Foundations, discovery doc, and the grounding core (W1–W2)
Owns: root config (`package.json`, `pnpm-workspace.yaml`, `turbo.json`, `.github/workflows/*`, `docker-compose.yml`, `.env.example`), `docs/**` (PLAN.md = this plan, statsbomb-findings.md, DATA_LICENCES.md, adr/0001–0010), `discovery/**`, `packages/shared/**`, `apps/api/src/ai/grounding/**` (corpus, facts, validator, render; pure modules + tests only), `apps/api/src/cards/**`, `data/pipeline/**`
Read: `~/.claude/skills/dashboard-platform/references/{house-style,discovery,connectors,analytics}.md` and `assets/backend/app/core/{grounding,charts,periods}.py` (behaviour to re-specify as tests, not to copy); this plan §2, §4, §5, §6
Acceptance:
- Findings doc in the discovery.md shape with the counts from §2; licence doc quotes §1.2.1, §1.4, §7
- `pnpm data:build --scope=fixture` builds a DuckDB from the synthetic fixtures (A: 1 comp, B: 2 comps); `--scope=pl1516` downloads only the PL (380 matches), is resumable and idempotent (a second run is a no-op); the manifest records claimed vs retrieved; the `big4_1516` and `full` scopes are defined but **not run**
- `docs/DATA_EXPANSION.md` written from §16
- Corpus/validator/facts/coerce/buildDashboard/windows have red→green tests covering every rule in §5 and §10
- Wikidata age mapping produced with a coverage %
- CI green: lint, typecheck, unit
Test: `pnpm turbo test --filter=shared --filter=pipeline --filter=api -- grounding cards`

### Phase 2: xG, xT, and metrics (W3–W4)
Owns: `data/ml/**`, `data/pipeline/src/transforms/**`, `data/pipeline/src/apply-models/**`, `packages/shared/src/tunables.ts`, `docs/METRICS.md`
Read: §9 metric specs; Phase 1 Parquet schemas
Acceptance: eval report (log loss, Brier, calibration vs `statsbomb_xg`); ONNX + coefficients parity < 1e-5; xT cross-check; every §9 metric has a hand-computed fixture test; full DB has `player_season_metric` and `team_match` populated; PL 2015/16 actual points match reality
Test: `pnpm turbo test --filter=pipeline && cd data/ml && pytest`

### Phase 3: API core, web shell, Home and Profile (W5–W6)
Owns: `apps/api/src/{app.module.ts,main.ts,config,data,health,search,players,common}/**`, `apps/web/**` (shell, theme, cards, pitch library, Home, Profile), `packages/api-client/**`
Read: §7, §8, Phase 1 Card contract
Acceptance: compose `up` works end to end on fixture data; Swagger + generated client in sync (CI drift check); Home + Profile with per-card states; pitch component tests; first Playwright tests green
Test: `pnpm turbo test e2e --filter=api --filter=web`

### Phase 4: Compare, Similar, Team, and first public deploy (W7–W8)
Owns: `apps/api/src/{similarity,teams,compare,roles}/**`, `data/ml/roles/**`, `apps/web/app/{compare,teams,players/[id]/similar}/**`, `docs/roles-validation.md`, deploy docs
Read: §8 rows 4.3–4.5, §9 similarity/xPts/bridge
Acceptance: role clusters validated in a doc; bridge closes for every team (property test); weak positions link pre-filtered; deployed public URL with attribution
Test: `pnpm turbo test e2e --filter=api --filter=web`

### Phase 5: Shortlist, Report, Squad lab, Replay (W9–W10)
Owns: `apps/api/src/{squad-lab,matches,replay}/**`, `apps/web/app/{shortlist,squad-lab,matches,players/[id]/report}/**`, `apps/web/lib/storage/**`
Read: §8 rows 4.6–4.8, 4.10; §7 stream cleanup
Acceptance: storage-unavailable fallback tested; print view 2–3 A4 pages; what-if is deterministic with assumptions and range; SSE abort leaves 0 timers; Playwright full scout flow green
Test: `pnpm turbo test e2e --filter=api --filter=web`

### Phase 6: AI layer, evals, Understat, hardening, README (W11–W12)
Owns: `apps/api/src/ai/{llm,narration,agent,actions}/**`, `apps/web/components/ai/**`, `evals/**`, `data/pipeline/src/providers/understat.ts`, `README.md`
Read: §10, §4 AI rows, skill `references/{ai-layer,llm-config}.md`; re-verify Groq/Gemini limits and structured-output support on the day
Acceptance: eval invented-number rate 0 in CI; AI-off path verified; ledger and budget working; Understat adapter off by default; p95 latency measured and in the README; README has the GIF, Mermaid, xG and eval results, attribution
Test: `pnpm turbo test e2e --filter=api --filter=web && pnpm --filter evals run --fixtures`
