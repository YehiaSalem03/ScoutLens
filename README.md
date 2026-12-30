# ScoutLens

**A football scouting app that shows its working.** Search 550 Premier League players from
2015/16, see what each one is good at and how sure the numbers are, replay any match, and
print a one-page scouting report.

_Demo clip: coming soon._

**Live demo:** _coming soon_

**Does it work?** Frozen at 1 January 2016, ScoutLens found 12 players with a strong second half
that counting goals plus assists did not pick, and putting the two lists together finds 15 of 25
(added later). The official result is still No: on its own, ScoutLens had 13 of 25, level with
goals plus assists, which had 12 that ScoutLens missed. It also missed Vardy and Kanté.
[Read the case study](docs/case-study/WRITEUP.md).

Built by Yehia Salem · [yehiasalem03.github.io](https://yehiasalem03.github.io/) ·
Data: [StatsBomb Open Data](https://github.com/statsbomb/open-data)

## Worth a closer look

**If you work in football**

- Percentiles against players in the same position, with an 80% range where the data supports one.
- Every team's points against the points its chances were worth, and a set-piece report that
  separates danger from luck.
- A one-page A4 report per player: what stands out, what to worry about, how sure we are.
- Centre-backs, holding midfielders and box-to-box midfielders each rated on their own stats, with
  [the weights and their reasons](docs/METRICS.md#position-ratings).

**If you build models**

- The case study's rules were [written before any result](docs/case-study/PROTOCOL.md). To test
  for leaks, all 190 later matches were corrupted and the build came out identical.
- The simpler xG model won on held-out matches, so it ships. StatsBomb's own xG is still better,
  and [the table says so](#own-xg-model).
- Three metrics failed their check, so they show no range
  ([model card](data/ml/reports/shrinkage/model_card.md)).

**If you build for the web**

- One zod schema set generates the API contract and the typed client. CI fails if they drift.
- Home scored 97 for mobile performance, live pitch and demo included, and the case study page 100
  (medians of 5 local runs, [how](docs/perf.md)).
- About players, teams and figures, the AI may only phrase facts the code computed. A number it
  cannot trace is rejected ([how](#the-ai-layer-and-how-it-is-checked)).

## Try a job

On a fresh visit Home plays its season on the live pitch, then asks "What's your job today?". Each
answer is a hands-on demo on the real product: ten steps, about five and a half minutes, with
guesses and blind choices along the way.

| Job     | The task                                                                | Starts it directly |
| ------- | ----------------------------------------------------------------------- | ------------------ |
| Scout   | Find the next Kanté: watch him win the ball, then pick from three blind | `/?demo=scout`     |
| Analyst | Beat the champions: choose who to mark and where to hurt Leicester      | `/?demo=analyst`   |
| Fan     | Relive the title as a quiz out of 10, then say: skill or luck?          | `/?demo=fan`       |

The Fan demo plays two of the season's goals like a match night, with the pitch full screen under a
scoreboard, replays the season 1,000 times and turns over your own club's card.

Every step can be left to look around the site and picked up again. Stadium sound is off until
switched on, and each demo ends with a result card to save or share. It needs the real season: on
the made-up data it is not offered. Its questions to Scout Desk are served from saved answers,
which are not in git; a fresh clone has none, so those steps ask the AI, as the chat does anywhere
else on the site.

## Run it

You need Node 24 (24.16 or later) and pnpm 12. `corepack enable` sets up pnpm; on Windows, run it
once from an administrator terminal. Docker is optional.

### Try it on made-up data (no download)

With Docker, in one command (web on http://localhost:3000, API on :3001):

```sh
DATA_SCOPE=fixture docker compose up --build                  # macOS, Linux, Git Bash
```

```powershell
$env:DATA_SCOPE='fixture'; docker compose up --build          # PowerShell
```

Without Docker, install and build the data once:

```sh
pnpm i
pnpm data:build --scope=fixture                               # about a second
```

Then run the API and the web app, each in its own terminal:

```sh
DATA_SCOPE=fixture pnpm --filter @scoutlens/api dev           # terminal 1: macOS, Linux, Git Bash
pnpm --filter @scoutlens/web dev                              # terminal 2: http://localhost:3000
```

```powershell
$env:DATA_SCOPE='fixture'; pnpm --filter @scoutlens/api dev   # terminal 1: PowerShell
pnpm --filter @scoutlens/web dev                              # terminal 2: http://localhost:3000
```

### Run it on the real season

Premier League 2015/16 is the default. The first build downloads about 1.2 GB. PowerShell keeps
`DATA_SCOPE` for the rest of the session, so open new terminals if you set it above.

With Docker, one command downloads, builds and serves:

```sh
docker compose up --build
```

Without Docker:

```sh
pnpm data:build --scope=pl1516       # download, standardise, build (resumable, idempotent)
pnpm data:check --scope=pl1516       # sanity checks, including the final table (Leicester 81 pts)
pnpm --filter @scoutlens/api dev     # terminal 1
pnpm --filter @scoutlens/web dev     # terminal 2
```

Optional: `pnpm data:enrich-age` looks up birth date, height, preferred foot and nationality on
Wikidata (CC0), so the age filters work. The case study page stays empty until you also run
[its steps](docs/case-study/RUN.md), about 20 minutes. Larger data scopes are opt-in
([`docs/DATA_EXPANSION.md`](docs/DATA_EXPANSION.md)).

**AI is off unless you give it a key.** Copy `apps/api/.env.example` to `apps/api/.env`, set
`GEMINI_API_KEY` or `GROQ_API_KEY`, and restart the API. The Compose file passes no key through,
so AI stays off under Docker. Without a key every AI panel says so and the rest works as normal.

## Screens

| Screen       | Route                                           | What it shows                                                                                               |
| ------------ | ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Home         | `/`                                             | The season's headline, a live shot map, player search and filters, and the way into the demo                |
| Profile      | `/players/[id]`                                 | Radar, form, key metrics with ranges, action values, pitch maps                                             |
| Similar      | `/players/[id]/similar`                         | Closest players with shared strengths and the biggest difference, roles                                     |
| Report       | `/players/[id]/report`                          | One A4 page to save as PDF: stands out, worry about, how sure                                               |
| Compare      | `/compare?ids=`                                 | Up to three players on one radar, a metric table, shot maps                                                 |
| Teams        | `/teams`, `/teams/[id]`                         | Points against expected points, weak positions, style, set pieces                                           |
| Shortlist    | `/shortlist`                                    | A board and a shadow team, stored in the browser, with export and import                                    |
| Squad lab    | `/squad-lab`                                    | Swap a shortlisted player into a slot: an estimate with its range                                           |
| Replay       | `/matches`, `/matches/[id]/replay`              | Key moments explained step by step; any match played back: score, xG, momentum, substitutions, pass network |
| Case study   | `/case-studies/would-scoutlens-have-found-them` | The halfway-point test: what it picked and what it missed                                                   |
| How it works | `/how-it-works`                                 | The data, the models, how far to trust them                                                                 |
| Chat         | drawer on every page                            | Scout Desk: a verdict, the points behind it and a caution, every figure traceable, names linked             |

## Develop

```sh
pnpm turbo lint typecheck test                 # lint, typecheck and unit tests
pnpm format:check                              # formatting, as CI checks it
pnpm --filter @scoutlens/api test:e2e          # API against the fixture database
pnpm --filter @scoutlens/web exec playwright install chromium   # once, before the next line
pnpm --filter @scoutlens/web e2e               # Playwright against built API + web (fixture data)
pnpm --filter evals eval --fixtures            # the offline eval suite
pnpm gen:client                                # regenerate the typed API client after a schema change
```

CI runs on the synthetic `fixture` scope only.

## How it fits together

The full picture, with the request, AI and replay paths, is in
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

```mermaid
flowchart LR
  SB[StatsBomb Open Data] --> P[pipeline: fetch, standardise, Parquet]
  US[Understat adapter: optional, local only] -.-> P
  P --> M[models: xG, xT, VAEP, roles, similarity, shrinkage]
  M --> D[(DuckDB, read-only)]
  D --> A[NestJS API: cards and dashboards]
  A --> W[Next.js web]
  A --> G[grounding: every figure checked by code]
  G --> L[LLM client: Groq and Gemini, budget, ledger]
  L --> G
  G --> A
  S[packages/shared: card contract, tunables] --- A
  S --- W
  E[evals: 72 questions, CI gate] --> G
```

- `data/pipeline` builds a read-only DuckDB from the raw JSON behind a `DataProvider` interface;
  `data/ml` trains the models (Python); the pipeline applies their committed exports, so a data build
  needs no Python.
- `apps/api` answers with typed **cards** (a chart, its caveats and a plain insight); a failing card is
  reported by name and never takes down its neighbours.
- `apps/web` renders cards with per-card loading, empty (with a reason) and error states.
- `packages/shared` holds the card contract and the analysis thresholds, each with its provenance.
- The API and its typed client are generated from one zod schema set (OpenAPI), and CI fails on drift.

## Results

### Own xG model

Trained on Premier League 2015/16 shots (penalties excluded and given an empirical constant), split
**by match** so no match straddles train and test. Held-out set: 76 matches, 2009 shots, 9.26% goal
rate. Inputs include distance, angle and, from each shot's freeze frame, where the
defenders and goalkeeper stood. Full report with calibration:
[`data/ml/reports/xg/xg_eval.md`](data/ml/reports/xg/xg_eval.md).

| Model                          | Log loss | Brier  | AUC   |
| ------------------------------ | -------- | ------ | ----- |
| Logistic regression (shipped)  | 0.2567   | 0.0725 | 0.788 |
| XGBoost                        | 0.2598   | 0.0728 | 0.779 |
| StatsBomb's own xG (reference) | 0.2522   | 0.0699 | 0.791 |

The simpler model won on held-out log loss, so it ships, though the 95% interval of its lead over
XGBoost includes zero. It does not beat StatsBomb's xG, which is trained on far more data and richer
inputs. The shipped model is exported as coefficients evaluated in TypeScript, and XGBoost as ONNX; parity
tests hold each to within 1e-5 of Python on 500 synthetic shots. The other models have their own cards in
[`data/ml/reports`](data/ml/reports).

### AI evaluation (offline fixtures)

`pnpm --filter evals eval --fixtures` replays 72 questions (66 answered, 6 adversarial ones refused before
any model call). **These cassettes are scripted, not recordings of a live model**, so the validator and
tool-selection figures below test the grounding pipeline and the tool policy, not model quality. A live
run (`eval --live`) takes a Gemini or a Groq key from the environment. The separate GitHub workflow
([`.github/workflows/evals-live.yml`](.github/workflows/evals-live.yml)) needs `GROQ_API_KEY`.

| Metric                       | Result          | Gate                                                              |
| ---------------------------- | --------------- | ----------------------------------------------------------------- |
| Invented-number rate         | 0.0%            | must be 0 (CI fails)                                              |
| Forbidden-phrase rate        | 0.0%            | must be 0 (CI fails)                                              |
| Questions that could not run | 0               | must be 0 (CI fails)                                              |
| Validator pass, first try    | 100% (scripted) | reported                                                          |
| Tool-selection F1            | 1.00 (scripted) | target 0.8                                                        |
| Answer coverage              | 58.3%           | reported; low by design on fixture data, which has no percentiles |

### Performance and accessibility

Measured locally on the real 2015/16 data on 24 December 2026. First requests (nothing cached) to the
player dashboard, team dashboard, shot map and similar players answer in under 200 ms at p99, and
repeat requests in about 3 ms at the median. On Lighthouse's mobile preset the median scores were 99 for
Home (97 on 29 December, with the demo), 99 for a player, 98 for a team, 98 for compare, 99 for a replay and 100 for the case study page,
with accessibility 100 on every run. Method, every run and the fixes made:
[`docs/perf.md`](docs/perf.md).

## The AI layer, and how it is checked

Card summaries and "Ask why" fill in a template ([ADR 0006](docs/adr/0006-placeholder-grounding.md)):

1. The API builds the card and a **fact registry** from the card payload. The model sees facts with
   ids, never raw figures it could restate loosely.
2. It must answer as strict JSON with `{fact_id}` placeholders where numbers belong.
3. A **validator** (ten rules, two of them for card text only) rejects unknown ids, unknown names and
   bare numbers; one repair is allowed.
4. The text is rendered from the registry, then a **second gate** checks every number against what the
   model was actually shown. Any failure falls back to a deterministic template.
5. The UI shows which source produced the text (model or template) and links each figure to its evidence.

The chat and investigation agents use named read-only tools, handles instead of free SQL, a refusal
screen for questions about fees, odds, injuries and tracking data, a cap on history and tool rounds, and
a request and token budget with a USD ledger. The chat also answers general football questions (what a
false nine is); those are labelled as not from the data and may name no player, team or statistic.
Decisions are in [`docs/adr/`](docs/adr).

Scout Desk, the chat panel, looks things up with a light model and writes with a strong one, or with the
light one when the answer only reads figures out. The writer puts a citation after each figure, and the
server checks the figures, names and judgement words before anything is shown
([ADR 0012](docs/adr/0012-cite-and-verify.md)). The panel docks beside the page on a wide screen and is
a sheet on a phone:

- A verdict first, then the points, with any caution marked "Watch" or "Against".
- Hover or focus a figure to see what it is; a player or team name links to its page.
- On a player, team, match or compare page, "this player", "this match" and "these players" mean what
  is on screen.
- When no model can answer, or its draft fails the check, a computed summary says so.

## Optional Understat adapter

`data/pipeline/src/providers/understat.ts` implements the same `DataProvider` interface for Understat
shot data, to show the seam is real. Understat publishes no terms, so the adapter is **off by default
(`UNDERSTAT_ENABLED=1` to construct it), local only, and never part of the public demo**. It is not
wired into the CLI; its tests use synthetic pages.

## Documentation

[`docs/case-study/WRITEUP.md`](docs/case-study/WRITEUP.md) (the halfway-point test),
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) (how the system is built), [`docs/METRICS.md`](docs/METRICS.md) (every metric:
formula, inputs, edge cases), [`docs/statsbomb-findings.md`](docs/statsbomb-findings.md) (what the data
is and the traps in it), [`docs/adr/`](docs/adr) (decisions), [`docs/DEPLOY.md`](docs/DEPLOY.md),
[`docs/DATA_EXPANSION.md`](docs/DATA_EXPANSION.md), [`docs/DATA_LICENCES.md`](docs/DATA_LICENCES.md),
[`docs/roles-validation.md`](docs/roles-validation.md), [`docs/perf.md`](docs/perf.md).

## Data, attribution and licence

Football data is provided by [StatsBomb](https://statsbomb.com) under their Open Data licence, and the
StatsBomb logo and attribution appear on every page and on the printed report. The data is **never
committed to this repository**, and images that contain the built database must stay private (see
[`docs/DATA_LICENCES.md`](docs/DATA_LICENCES.md) and [`docs/DEPLOY.md`](docs/DEPLOY.md)). Test fixtures are
synthetic. Player birth dates, heights, preferred feet and nationalities come from Wikidata (CC0). The
code is MIT licensed ([`LICENSE`](LICENSE)); that licence does not cover the StatsBomb data.
