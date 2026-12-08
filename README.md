# ScoutLens

A football scouting app built on [StatsBomb Open Data](https://github.com/statsbomb/open-data):
search players, read a profile with percentile radars and pitch maps, compare players, find
similar players with explained matches, and read a team through expected points, a
goal-difference bridge, position strength and rule-based recommended actions.

Status: **v1, data-only**. Every number on screen is computed deterministically from the data.
The grounded AI layer, shortlist, squad lab, match replay and printed report are planned and
not built yet (`docs/PLAN.md`).

## What you can do today

| Screen | Route | What it shows |
|---|---|---|
| Players | `/` | Search and filter by position, age, minutes; sortable percentile table |
| Profile | `/players/[id]` | Highlights, radar, form trend, key metrics, shot / heat / pass / defensive maps |
| Similar | `/players/[id]/similar` | Cosine neighbours with three shared strengths and the biggest difference, role clusters |
| Compare | `/compare?ids=` | Up to three players on one radar, metric table, shot maps |
| Teams | `/teams` | League table with points left on the table (xPts minus points) |
| Team | `/teams/[id]` | Overview (headline, hero KPIs, goal-difference waterfall, xPts by match), Insights (weak positions, style ranks, actions). What-if and Investigate are placeholders. |

## Run it

Requirements: Node 24, pnpm 12 (`corepack enable`), Docker (optional).

**Fastest, no download (synthetic fixture data):**

```sh
pnpm i
pnpm data:build --scope=fixture          # about a second
DATA_SCOPE=fixture pnpm --filter @scoutlens/api dev     # http://localhost:3001/health
pnpm --filter @scoutlens/web dev                        # http://localhost:3000
```

**With Docker Compose:**

```sh
DATA_SCOPE=fixture docker compose up --build   # under a minute
docker compose up --build                      # Premier League 2015/16: downloads ~1.2 GB once
```

The default scope is `pl1516` (380 matches). Larger scopes are opt-in and documented in
`docs/DATA_EXPANSION.md`.

**Real data without Docker:**

```sh
pnpm data:build --scope=pl1516     # download, standardise, build the DuckDB (resumable)
pnpm data:check --scope=pl1516     # sanity checks, including the real final table
DATA_SCOPE=pl1516 pnpm --filter @scoutlens/api dev
```

Optional: `pnpm data:enrich-age` looks up birth dates on Wikidata (CC0) so age filters work
(about 90% coverage).

## Develop

```sh
pnpm turbo lint typecheck test                 # everything, as CI runs it
pnpm --filter @scoutlens/api test:e2e          # API against the fixture database
pnpm --filter @scoutlens/web e2e               # Playwright against built API + web (fixture data)
pnpm gen:client                                # regenerate the typed API client after a schema change
```

CI uses the synthetic `fixture` scope only.

## How it fits together

```mermaid
flowchart LR
  SB[StatsBomb Open Data] --> P[pipeline: fetch, standardise, Parquet]
  P --> M[models: own xG, xT grid, roles]
  M --> D[(DuckDB, read-only)]
  D --> A[NestJS API, cards and dashboards]
  A --> W[Next.js web]
  S[packages/shared: card contract, tunables] --- A
  S --- W
```

- `data/pipeline` builds a read-only DuckDB from the raw JSON; `data/ml` trains the xG model, the xT grid and the player roles (Python), and the pipeline applies them.
- `apps/api` answers with typed **cards** (a chart, its caveats and a plain insight); a failing card is reported by name and never takes down its neighbours.
- `apps/web` renders cards with per-card loading, empty (with a reason) and error states.
- `packages/shared` holds the card contract and every threshold with its provenance.

Documentation: [`docs/PLAN.md`](docs/PLAN.md) (design and schedule), [`docs/METRICS.md`](docs/METRICS.md)
(every metric: formula, inputs, edge cases), [`docs/adr/`](docs/adr) (decisions),
[`docs/DEPLOY.md`](docs/DEPLOY.md), [`docs/DATA_EXPANSION.md`](docs/DATA_EXPANSION.md),
[`docs/DATA_LICENCES.md`](docs/DATA_LICENCES.md).

## Data and licence

Football data is provided by [StatsBomb](https://statsbomb.com) under their Open Data licence;
the StatsBomb logo and attribution appear on every page. The data is **never committed to this
repository**, and images that contain the built database must stay private (see
`docs/DATA_LICENCES.md` and `docs/DEPLOY.md`). Test fixtures are synthetic. Player birth dates
come from Wikidata (CC0). The code is MIT licensed (`LICENSE`).
