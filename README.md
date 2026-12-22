# ScoutLens

A football scouting app built on [StatsBomb Open Data](https://github.com/statsbomb/open-data):
search players, read a profile with percentile radars and pitch maps, compare players, find
similar players with explained matches, read a team through expected points and a
goal-difference bridge, build a shortlist and print a report, try a squad what-if, replay a match
live, and ask questions of a grounded AI assistant that is not allowed to invent a number.

Built by Yehia Salem · [yehiasalem03.github.io](https://yehiasalem03.github.io/)

<!-- DEMO: add a 60 to 90 second screen recording or GIF here (search -> profile -> compare -> shortlist -> report). -->

> Demo video / GIF: _placeholder, to be recorded._
> Live demo: _placeholder, deploy is left to the owner (see [`docs/DEPLOY.md`](docs/DEPLOY.md))._

Every figure on screen is computed deterministically from the data. The AI layer only phrases
facts the code already computed, and a number it cannot trace to the data is rejected before the
user sees it (see [The AI layer](#the-ai-layer-and-how-it-is-checked)).

## What you can do

| Screen    | Route                              | What it shows                                                                                                                                                |
| --------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Players   | `/`                                | Search and filter by position, age, minutes; sortable percentile table                                                                                       |
| Profile   | `/players/[id]`                    | Highlights, radar, form trend, key metrics, shot / heat / pass / defensive maps                                                                              |
| Similar   | `/players/[id]/similar`            | Cosine neighbours with three shared strengths and the biggest difference, role clusters                                                                      |
| Compare   | `/compare?ids=`                    | Up to three players on one radar, metric table, shot maps                                                                                                    |
| Teams     | `/teams`, `/teams/[id]`            | League table with points left on the table (xPts minus points), goal-difference waterfall, weak positions, style ranks, rule-based actions, AI investigation |
| Shortlist | `/shortlist`                       | Kanban board with keyboard drag and drop, stored in the browser, versioned export and import                                                                 |
| Report    | `/players/[id]/report`             | A4 print report in a light theme, with attribution and data window                                                                                           |
| Squad lab | `/squad-lab`                       | Assign a shortlisted player to a slot and get a deterministic estimate with its range and assumptions                                                        |
| Replay    | `/matches`, `/matches/[id]/replay` | Server-driven match replay over SSE: running score, cumulative xG, momentum, substitution impact, pass network                                               |
| Chat      | drawer on every page               | Tool-using assistant with a visible tool trace                                                                                                               |

## Run it

Requirements: Node 24.16 or later (24.x), pnpm 12 (`corepack enable`), Docker (optional).

**One command, no download (synthetic fixture data):**

```sh
DATA_SCOPE=fixture docker compose up --build   # under a minute; web on :3000, API on :3001
```

**Without Docker:**

```sh
pnpm i
pnpm data:build --scope=fixture                          # about a second
DATA_SCOPE=fixture pnpm --filter @scoutlens/api dev      # http://localhost:3001/health
pnpm --filter @scoutlens/web dev                         # http://localhost:3000
```

**Real data (Premier League 2015/16, the default scope):**

```sh
docker compose up --build          # downloads ~1.2 GB once, then builds the DuckDB
# or, natively:
pnpm data:build --scope=pl1516     # download, standardise, build (resumable, idempotent)
pnpm data:check --scope=pl1516     # sanity checks, including the real final table (Leicester 81 pts)
DATA_SCOPE=pl1516 pnpm --filter @scoutlens/api dev
```

Larger scopes are opt-in and documented in [`docs/DATA_EXPANSION.md`](docs/DATA_EXPANSION.md). Optional:
`pnpm data:enrich-age` looks up birth dates on Wikidata (CC0) so age filters work (about 90% coverage).

**AI is off unless you give it a key.** Copy `apps/api/.env.example` to `apps/api/.env`, set
`AI_ENABLED=1` and `GROQ_API_KEY` (a Gemini key is the fallback provider). Without a key every AI
panel says so and the rest of the app is unaffected.

## Develop

```sh
pnpm turbo lint typecheck test                 # everything, as CI runs it
pnpm --filter @scoutlens/api test:e2e          # API against the fixture database
pnpm --filter @scoutlens/web e2e               # Playwright against built API + web (fixture data)
pnpm --filter evals run --fixtures             # the offline eval suite
pnpm gen:client                                # regenerate the typed API client after a schema change
```

CI runs on the synthetic `fixture` scope only.

## How it fits together

```mermaid
flowchart LR
  SB[StatsBomb Open Data] --> P[pipeline: fetch, standardise, Parquet]
  US[Understat adapter: optional, local only] -.-> P
  P --> M[models: own xG, xT grid, roles]
  M --> D[(DuckDB, read-only)]
  D --> A[NestJS API: cards and dashboards]
  A --> W[Next.js web]
  A --> G[grounding: fact registry, validator, corpus check]
  G --> L[LLM client: Groq then Gemini, budget, ledger]
  L --> G
  G --> A
  S[packages/shared: card contract, tunables] --- A
  S --- W
  E[evals: 56 questions, CI gate] --> G
```

- `data/pipeline` builds a read-only DuckDB from the raw JSON behind a `DataProvider` interface;
  `data/ml` trains the xG model, the xT grid and the player roles (Python) and the pipeline applies them.
- `apps/api` answers with typed **cards** (a chart, its caveats and a plain insight); a failing card is
  reported by name and never takes down its neighbours.
- `apps/web` renders cards with per-card loading, empty (with a reason) and error states.
- `packages/shared` holds the card contract and every threshold with its provenance.
- The API and its typed client are generated from one zod schema set (OpenAPI), and CI fails on drift.

## Results

### Own xG model

Trained on Premier League 2015/16 shots (penalties excluded and given an empirical constant), split
**by match** so no match straddles train and test. Held-out set: 76 matches, 2009 shots, 9.26% goal
rate. Features come from the shot freeze frames. Full report with calibration:
[`data/ml/reports/xg/xg_eval.md`](data/ml/reports/xg/xg_eval.md).

| Model                          | Log loss | Brier  | AUC   |
| ------------------------------ | -------- | ------ | ----- |
| Logistic regression (shipped)  | 0.2587   | 0.0732 | 0.785 |
| XGBoost                        | 0.2646   | 0.0743 | 0.774 |
| StatsBomb's own xG (reference) | 0.2522   | 0.0699 | 0.791 |

The simpler model won on held-out log loss, so it ships. It does not beat StatsBomb's xG, which is
trained on far more data and richer inputs. The shipped model is exported as coefficients evaluated in
TypeScript and as ONNX; a parity test checks the two agree to under 1e-5 on 500 synthetic shots.

### AI evaluation (offline fixtures)

`pnpm --filter evals run --fixtures` replays 56 questions (50 answered, 6 adversarial ones refused before
any model call). **These cassettes are scripted, not recordings of a live model**, so the validator and
tool-selection figures below test the grounding pipeline and the tool policy, not model quality. A live
run (`--live`, needs `GROQ_API_KEY`) is a separate workflow ([`.github/workflows/evals-live.yml`](.github/workflows/evals-live.yml)).

| Metric                       | Result          | Gate                                                              |
| ---------------------------- | --------------- | ----------------------------------------------------------------- |
| Invented-number rate         | 0.0%            | must be 0 (CI fails)                                              |
| Forbidden-phrase rate        | 0.0%            | must be 0 (CI fails)                                              |
| Questions that could not run | 0               | must be 0 (CI fails)                                              |
| Validator pass, first try    | 100% (scripted) | reported                                                          |
| Tool-selection F1            | 1.00 (scripted) | target 0.8                                                        |
| Answer coverage              | 41.3%           | reported; low by design on fixture data, which has no percentiles |

### Performance and accessibility

Local p97.5 latency for the heaviest cold endpoints (player dashboard, team dashboard, similar) is under
50 ms on the real 2015/16 data, and 7 to 10 ms warm; Lighthouse accessibility is 100 on the audited
screens. Method, tables and the fixes made: [`docs/perf.md`](docs/perf.md).

## The AI layer, and how it is checked

1. The API builds the card and a **fact registry** from the card payload. The model sees facts with
   ids, never raw figures it could restate loosely.
2. It must answer as strict JSON with `{fact_id}` placeholders where numbers belong.
3. A **validator** (eight rules) rejects unknown ids, unknown names and bare numbers; one repair is allowed.
4. The text is rendered from the registry, then a **second gate** checks every number against what the
   model was actually shown. Any failure falls back to a deterministic template.
5. The UI shows which source produced the text (model or template) and links each figure to its evidence.

The chat and investigation agents use named read-only tools, handles instead of free SQL, a refusal
screen for questions about fees, odds, injuries and tracking data, a 6-turn cap, and a request and
token budget with a USD ledger. Decisions are in [`docs/adr/`](docs/adr).

## Optional Understat adapter

`data/pipeline/src/providers/understat.ts` implements the same `DataProvider` interface for Understat
shot data, to show the seam is real. Understat publishes no terms, so the adapter is **off by default
(`UNDERSTAT_ENABLED=1` to construct it), local only, and never part of the public demo**. It is not
wired into the CLI; its tests use synthetic pages.

## Documentation

[`docs/PLAN.md`](docs/PLAN.md) (design and schedule), [`docs/METRICS.md`](docs/METRICS.md) (every metric:
formula, inputs, edge cases), [`docs/statsbomb-findings.md`](docs/statsbomb-findings.md) (what the data
is and the traps in it), [`docs/adr/`](docs/adr) (decisions), [`docs/DEPLOY.md`](docs/DEPLOY.md),
[`docs/DATA_EXPANSION.md`](docs/DATA_EXPANSION.md), [`docs/DATA_LICENCES.md`](docs/DATA_LICENCES.md),
[`docs/roles-validation.md`](docs/roles-validation.md), [`docs/perf.md`](docs/perf.md).

## Data, attribution and licence

Football data is provided by [StatsBomb](https://statsbomb.com) under their Open Data licence, and the
StatsBomb logo and attribution appear on every page and on the printed report. The data is **never
committed to this repository**, and images that contain the built database must stay private (see
[`docs/DATA_LICENCES.md`](docs/DATA_LICENCES.md) and [`docs/DEPLOY.md`](docs/DEPLOY.md)). Test fixtures are
synthetic. Player birth dates come from Wikidata (CC0). The code is MIT licensed (`LICENSE`).
