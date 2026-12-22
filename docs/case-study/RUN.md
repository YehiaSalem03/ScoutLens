# How to run the case study

The rules are in [PROTOCOL.md](PROTOCOL.md), and [FROZEN_BUILD.md](FROZEN_BUILD.md) explains the frozen build. The season must already be in `data/raw`.

Run these in order, from a commit with no uncommitted changes:

```
node scripts/heavy.mjs -- pnpm data:build
node scripts/heavy.mjs -- pnpm data:frozen
node scripts/heavy.mjs -- pnpm data:frozen:verify
node scripts/heavy.mjs -- pnpm data:case-study
```

| Command | Does | Takes about |
|---|---|---|
| `data:build` | Builds the normal database | 2 minutes |
| `data:frozen` | Builds the copy that has only seen matches before 2016 | 8 minutes |
| `data:frozen:verify` | Proves no later match reached it | 9 minutes |
| `data:case-study` | Scores everything, prints it, and loads it into the normal database | 2 minutes |

**Do not score if `data:frozen:verify` fails.** `data:case-study` does not check this for you. It does refuse to run if there is no finished frozen build, or if the pipeline, models or metrics have changed since.

`pnpm data:case-study --check` runs every step but prints only counts and writes nothing. Use it to find problems without seeing a result.

## What it prints

Every pick with its outcome, every baseline with its interval, both outcome views, the whole-ranking check, all the sensitivity checks, and the three players in full. The same inputs always give the same `case_study_id`.

## Where the results go

1. `data/build/case-study.json`, which git ignores.
2. Four tables in `data/build/scoutlens.duckdb`: `case_study`, `case_study_pick`, `case_study_rate` and `case_study_player`.
3. `GET /case-study` in the API.

Later runs of `data:build` load the file again by themselves. They skip it, with a warning, if the pipeline version, the match data or the VAEP model has changed. The tables are then empty and the API answers `available: false`, so old results are never shown. Run the four commands again to fill them.

A server needs only the finished `scoutlens.duckdb`, because the results are inside it. It holds real players' figures, so it must never be committed (ADR 0007).
