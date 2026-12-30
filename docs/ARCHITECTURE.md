# Architecture

ScoutLens is a scouting app over one frozen, public data set: StatsBomb Open Data, Premier League
2015/16 by default. A pipeline turns the raw JSON into one DuckDB file, a NestJS API reads that file
and nothing else writes to it, and a Next.js app draws what the API returns. An optional AI layer
phrases and looks up figures that code has already computed.

Related reading: [metric definitions](METRICS.md), [what the data is](statsbomb-findings.md),
[licence and safeguards](DATA_LICENCES.md), [deployment](DEPLOY.md), [performance](perf.md) and the
[decision records](adr/).

## Packages

| Path                  | Language          | Job                                                                                    |
| --------------------- | ----------------- | -------------------------------------------------------------------------------------- |
| `packages/shared`     | TypeScript        | zod schemas (the card contract), metric catalog, glossary, ratings, thresholds         |
| `packages/api-client` | TypeScript        | Typed client generated from the API's OpenAPI document                                 |
| `data/pipeline`       | TypeScript (Node) | Download, standardise, apply models, build the DuckDB file, check it                   |
| `data/ml`             | Python            | Train and evaluate the models; export them as files the pipeline reads                 |
| `apps/api`            | NestJS            | Read-only REST API, the replay stream and the AI routes                                |
| `apps/web`            | Next.js           | The screens                                                                            |
| `evals`               | TypeScript        | Questions, recorded replies and scoring for the AI layer                               |
| `discovery`           | TypeScript        | The first probe of the data source; writes counts only                                 |

A pnpm workspace and Turborepo hold the TypeScript packages together
([ADR 0001](adr/0001-monorepo-pnpm-turborepo.md)).

## Data flow

```mermaid
flowchart LR
  SB[StatsBomb Open Data JSON] --> F[fetch: raw cache and manifest]
  F --> S[standardise: Parquet]
  S --> ML[data/ml: train and evaluate]
  ML --> X[committed model exports]
  S --> B[build: apply models, compute metrics]
  X --> B
  WD[Wikidata, optional] --> B
  B --> DB[(scoutlens.duckdb)]
  DB --> API[apps/api]
  API --> WEB[apps/web]
  API <--> LLM[Groq and Gemini, optional]
```

- **Fetch** is resumable. A match is downloaded again only when its `last_updated` stamp changes,
  and the manifest records claimed, listed and retrieved match counts, so a gap is visible.
- **Standardise** maps the provider's JSON to vendor-neutral tables behind a `DataProvider`
  interface. An Understat adapter implements the same interface to prove the seam; it is off by
  default and not wired into the command line.
- **Build** creates the schema in [`sql/schema.sql`](../data/pipeline/sql/schema.sql), loads the
  Parquet, applies xG, xT, action values, roles, similarity and shrinkage from the committed exports,
  then computes player, rating and team tables. The file is written under a temporary name and
  renamed into place.
- **Training** is separate and only needed to change a model. A data build needs no Python.
- Every build has a `data_version`: a hash of the pipeline version, the match stamps, the model ids
  and the thresholds file. Caches and saved AI answers are keyed on it, so new data retires them.

The API computes very little on a request: metrics, percentiles and ratings are already rows
([ADR 0002](adr/0002-duckdb-read-only-store.md)). Scope (which competitions) is configuration, and
larger scopes follow [DATA_EXPANSION.md](DATA_EXPANSION.md).

## A request

1. The web app renders a page on the server, calling the API at `API_URL`. In the browser the same
   typed client calls `/api/*` on the web app's own origin, which Next rewrites to the API.
2. The API checks the takedown switch and the rate limit, then validates the input with zod.
3. For a cacheable route it answers from an in-memory LRU keyed by `data_version`, path and query,
   with an `ETag`. A route is cached only if it asks to be; the default is `no-store`.
4. Otherwise a service opens a short-lived read-only DuckDB connection and builds **cards**.
5. A card is a chart type, its rows, caveats, a plain insight and, when there is no data, the reason.
   Cards on a dashboard are built in isolation: one that throws is listed in `failed_charts` and the
   rest of the page renders.
6. The response is serialised through the same zod schema that generates the OpenAPI document, so the
   web app's types cannot drift from the API without CI failing.

The web app draws every card through one renderer, with its own loading, empty and error states. The
shortlist, shadow team and action feedback live in the browser; there are no accounts and no server
side user data.

## The AI layer

Every route works with the AI off, and returns text written by code in that case. Model and budget
choices are in [ADR 0011](adr/0011-llm-providers-and-budget.md). The only file that may import the
provider SDK is `llm-client.ts`, enforced by a lint rule, so budget, retry, circuit breaker and usage
ledger cannot be bypassed.

There are two grounding methods.

**Card summaries and Ask why** ([ADR 0006](adr/0006-placeholder-grounding.md)). The API builds the
card again from its reference, never from figures the browser sends, and registers each figure as a
fact. The model writes JSON with `{fact_id}` placeholders in place of numbers and names. A validator
rejects typed numbers and names, one repair is allowed, and the rendered text is then checked against
the card's own figures. On any failure the card shows its computed insight.

**The chat, Scout Desk and Investigate** ([ADR 0012](adr/0012-cite-and-verify.md)):

1. A rule-based screen refuses questions the data cannot answer (fees, odds, injuries, tracking) and
   attempts to override the instructions, before any model call.
2. A light model looks things up with named, read-only tools whose arguments are validated by zod.
   There is no SQL or expression field.
3. A second call writes the answer from the tool results, putting a citation after each figure. How
   hard the question is decides which model writes.
4. Code checks every figure, name and judgement word against the citations. A bullet that fails is
   dropped; if the first line fails, the draft is retried and then replaced by a summary of the tool
   rows. The reader never sees model text that did not pass.

The streaming routes send one line of NDJSON per step, so the panel shows each lookup while it runs.
The model's words arrive only in the final, checked message. Investigate is the same engine with its
own instructions and tool set, pointed at one team's season.

Answers to a first question are saved on disk per `data_version` and answer version, and reused
without a model call. The suggested questions have prepared answers. These files hold StatsBomb
figures and stay out of git.

The **evals** replay 72 questions through the real loop, tools and checks against a synthetic
database, with scripted model replies. CI fails on any invented number or forbidden phrase.

## Replay

`GET /matches/:id/replay` is a server-sent event stream
([ADR 0004](adr/0004-sse-replay-and-ndjson.md)). A guard does every refusal and loads the match before
the response starts, so a refusal keeps its status code. The clock belongs to the connection: pause,
scrub and speed changes close the stream and open another from a given event. After a dropped
connection `EventSource` sends `Last-Event-ID` and the stream resumes there. Running score, xG,
momentum and substitution effects are computed from the events seen so far. A client disconnect or a
process shutdown clears the timer.

## The demo

Home offers three jobs (Scout, Analyst, Fan), each a list of stops over the real screens.

- **The script** is built on the web server, at request time, by `/demo/script?route=`
  (`apps/web/lib/demo`). It asks the API for every figure, so none is written in the code or the
  tests. The players, team, matches and moments are named by id in `cast.ts`, the words are in
  `lib/strings-demo.ts`, and facts from outside the data are in `real-life.ts`, each with its source
  and the day it was read. A route that cannot be built from the data is not offered.
- **The card** (`components/demo`) sits in the app shell, so it stays up from page to page. Every
  page loads only a small store, mirrored to `sessionStorage` so a reload carries on; the card and
  its words arrive when a demo starts.
- **The pages do not know about it.** They mark elements with `data-demo` and say a button's work
  is done with `data-demo-done`. The card looks for those, lights them, keeps itself off them and
  can press them for the visitor.
- **The Fan job** is a quiz. Two of its stops are a goal watched full screen: the page's own move
  pitch is lifted by an attribute and CSS, under a scoreboard read off the move, and goes back when
  the stop is left. Its season is replayed 1,000 times in the browser from the chances in every
  match (`lib/demo/seasons.ts`).
- **A result link** carries only the job, the choices and the guesses. `/demo/card` draws the image
  from the data again, works out any score itself, and `/demo/result` is the page a shared link
  opens.

The browser tests walk each job with a made-up script, by pointer and by keyboard. The real stops
are walked by `node apps/web/scripts/demo-check.mjs`, which needs the real data and is run by hand.

## Caching

| What                 | Where                  | Key                                                              |
| -------------------- | ---------------------- | ---------------------------------------------------------------- |
| Read responses       | API memory (LRU, ETag) | `data_version`, path, query                                      |
| Card narrations      | API memory             | feature, prompt version, facts shown, `data_version`             |
| Chat answers         | Files on disk          | question, persona, page, card, data and answer versions          |
| Description searches | API memory             | text, competition, prompt version, catalog hash                  |
| Card data in browser | TanStack Query         | includes `data_version`                                          |

## Safety limits

| Limit                                  | Default           |
| -------------------------------------- | ----------------- |
| Requests per visitor                   | 120 a minute      |
| AI questions per visitor               | 30 in 24 hours    |
| Chat requests                          | 6 a minute        |
| Investigations                         | 2 a minute        |
| Open replay streams per address        | 4                 |
| Open chat or investigation per address | 1 of each         |
| Request body                           | 32 KB             |
| Text typed to the AI                   | 500 characters    |
| Conversation history                   | 6 turns           |
| Lookup rounds per answer               | 5 (investigate 6) |

Model requests are also counted per key and model against daily limits, with a dollar ceiling for a
billed key. `AI_ENABLED`, `REPLAY_ENABLED` and `PUBLIC_DEMO` switch off the AI, the replay or the
whole site with a restart. Security headers come from `helmet`, browser origins from an allow-list,
and error responses carry a request id and no stack.

The data itself is the strictest limit: no StatsBomb rows in git, no public image that contains the
database, no bulk or export route, capped responses
([ADR 0007](adr/0007-licence-posture-public-demo.md)).

## Testing

| Layer                                                                        | Tool                           | In CI |
| ---------------------------------------------------------------------------- | ------------------------------ | ----- |
| Units in every TypeScript package; metric SQL over hand-counted events       | Vitest, Testing Library        | Yes   |
| HTTP behaviour against a database built from synthetic matches               | Vitest, Supertest              | Yes   |
| AI grounding and tool choice                                                 | Eval replay                    | Yes   |
| Python models on synthetic data; Node and Python agree on each exported model | pytest, parity tests in Vitest | Yes   |
| Generated client and committed figures match their sources                   | drift checks                   | Yes   |
| Whole journeys and accessibility in a browser                                | Playwright, axe                | No    |

Tests and CI use synthetic data only. Checks against the real season (`data:check`, `ml:gate`, the
performance runs) are run by hand.
