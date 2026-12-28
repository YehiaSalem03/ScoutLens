# Data expansion guide: from Premier League 2015/16 to the full data set

ScoutLens is developed and tested on **Premier League 2015/16 only** (380 matches,
about 1.2 GB of raw StatsBomb JSON). The rest of the target data is added **later,
once the features are confirmed on PL data**. This runbook is how to do that.

The code handles several competitions from day one, so expanding is a
**configuration change plus a rebuild, not a code change**. Every step below is
safe to re-run.

> The command names below are the ones in `data/pipeline/package.json` (`data:fetch`,
> `data:standardise`, `data:build`, `data:check`, `data:enrich-age`). `data:build` runs fetch, standardise and the DuckDB build in order;
> every stage is idempotent, so it is cheap when nothing changed. Flags: `--scope=<name>`
> (else `DATA_SCOPE`, else `pl1516`), `--offline` (use the raw cache only), `--force`
> (re-standardise), `--fixture=b` (the two-competition synthetic set). If a command here
> differs from `data/pipeline/package.json`, the package.json is right: update this file
> in the same PR.

---

## The scopes

Set with the `DATA_SCOPE` env var; defined in `data/pipeline/config/scopes.ts`.

| Scope | Comp-seasons | Matches | Raw download | When |
|---|---|---|---|---|
| `fixture` | 2 synthetic matches (committed; fixture A = 1 comp, fixture B = 2 comps) | 2 | 0 | CI, unit and e2e tests |
| **`pl1516`** (default) | Premier League 2015/16 | 380 | ~1.2 GB | development, testing, first public demo |
| `big4_1516` | + La Liga, Serie A, Ligue 1 2015/16 | 1,517 | ~4.7 GB | after the features are confirmed (steps 1–10) |
| `full` | + Euro 2024, World Cup 2022 | 1,632 | ~5 GB | after `big4_1516` is verified (step 11) |

Counts were probed on 2026-12-07 (see `docs/statsbomb-findings.md`). Ligue 1
2015/16 has **377 of 380** matches. That is expected and is shown as a caveat on its
cards, not hidden.

**Why these and not others:** these are the only competition-seasons in StatsBomb
Open Data where *every team's* matches are present (needed for meaningful
percentiles and league tables). The single-club releases (Leverkusen 23/24, Barça
20/21, PSG 21/22 and 22/23, Inter Miami 2023, Leverkusen 15/16) are deliberately
excluded: one club per season makes percentiles meaningless.

---

## 0. Before you start

- [ ] The features are confirmed on PL data: all 10 screens work and the Playwright scout flow is green.
- [ ] At least **8 GB of free disk** (≈ 4.7 GB raw cache + ≈ 1 GB Parquet + the DuckDB file + headroom).
- [ ] Note the current `data_version` (`GET /health`).
- [ ] Back up `data/build/scoutlens.duckdb` as `scoutlens.pl1516.duckdb` (rollback).
- [ ] Re-read `docs/DATA_LICENCES.md`. **Nothing from StatsBomb is committed to git**, and data-bearing Docker images are built privately, never pushed to a public registry.

## 1. Re-check what StatsBomb offers now

```bash
pnpm discovery:probe --comps 11/27,12/27,7/27
```

Compare the match counts with the table above (La Liga 380, Serie A 380,
Ligue 1 377). If anything changed, first add a dated row to the "corrections"
table in `docs/statsbomb-findings.md`, *then* continue.

## 2. Choose the scope

Set `DATA_SCOPE=big4_1516` in `.env`.

To add a competition that is not listed, add
`{ competitionId, seasonId, kind: 'league' | 'tournament' }` to
`data/pipeline/config/scopes.ts`, with a comment saying **why** it is included
(the provenance rule applies to scope too).

## 3. Download (resumable)

```bash
pnpm data:fetch --scope=big4_1516
```

- Only matches missing from the raw cache are downloaded. The PL files are reused.
- If it is interrupted, run the same command again.
- Check `data/build/manifest.json`: `claimed` vs `retrieved` per comp-season.
  Ligue 1 at 377/380 is expected; anything else short is a finding.

## 4. Standardise to Parquet

```bash
pnpm data:standardise --scope=big4_1516
```

Read the coercion summary in the log (the `NULL` rate per field). Compare it with
the PL rates recorded in `docs/statsbomb-findings.md`. **A big jump means a new
data trap**: stop, investigate, and record it before building on it.

## 5. Enrich ages (new players only)

```bash
pnpm data:enrich-age --scope=big4_1516
```

1. Review `data/review/wikidata-ambiguous.csv`: pick the right Wikidata QID, or leave it blank (blank = unknown age, never 0).
2. Run the command again to apply.
3. Record the new age coverage % in the findings doc.

The mapping file lives in `data/` (gitignored). Back it up.

## 6. Retrain the models on the larger set

From `data/ml`:

```bash
python -m ml xg all --scope big4_1516
python -m ml xt --parquet ../build/parquet --scope big4_1516
python -m ml roles --parquet ../build/parquet --scope big4_1516
```

- **xG:** compare the new eval report with the PL-only one (log loss, Brier,
  calibration, vs `statsbomb_xg`). Keep whichever model wins on held-out data
  (XGBoost should gain the most: ~38k shots vs ~9.5k). The Node/Python parity
  test must pass again.
- **xT:** the socceraction cross-check must pass with the new grid.
- **Roles:** re-validate the labels in `docs/roles-validation.md`. The top 5
  players per cluster, in the uncommitted `data/review/roles-typical-players.md`,
  must still make football sense. Rename the labels if the
  centroids moved.

## 7. Rebuild DuckDB

```bash
pnpm data:build --scope=big4_1516
```

This produces a new `data_version`, because the matches and models changed. Every
API cache and cached AI narration invalidates by itself. Nothing to clear by hand.

## 8. Verify the data

```bash
pnpm data:check
```

- **Final tables match reality:** PL Leicester 81 pts; La Liga Barcelona 91;
  Serie A Juventus 91; Ligue 1 PSG 96 (with 3 matches missing, so expect a
  small gap and a caveat).
- **Percentile pools:** every position group in every league has at least
  `minPoolSize` players (see `packages/shared/src/tunables.ts`).
- `pnpm turbo test` still passes. It runs on the synthetic fixtures, so it should
  be unaffected; a failure here means something leaked from real data.
- Run the **live AI eval** job manually (GitHub Actions → `evals-live` →
  Run workflow) and compare it with the last result.

## 9. Verify the UI

- [ ] The competition switcher lists 4 leagues.
- [ ] The "other competitions only" filter on Similar players is now **enabled**.
- [ ] The squad-lab cross-competition adjustment slider now **appears**.
- [ ] Ligue 1 cards show the missing-matches caveat.
- [ ] Profile and Compare work across leagues; Compare shows a "different competitions" caveat.
- [ ] The report's data-window line names all loaded competitions.

## 10. Deploy and measure

1. Rebuild the private `api-with-data` image.
2. Check the DuckDB file size and the container's memory use against the host limit.
3. Re-measure p95 API latency and update the README.
4. Update the README's data-window line and the xG evaluation numbers.

## 11. Add the tournaments (`full`)

Repeat steps 1–10 with `DATA_SCOPE=full` (Euro 2024 + World Cup 2022,
`kind: 'tournament'`). Extra checks:

- [ ] The tournament minutes threshold (270, from `tunables.ts`) gives non-empty percentile pools.
- [ ] Tournament percentiles **never** mix with league pools.
- [ ] Match replay works on tournament matches.
- [ ] Decide whether tournament shots go into xG training (few shots, different context), and record the decision in an ADR under `docs/adr/`.

---

## Rollback

1. Set `DATA_SCOPE` back to the previous scope.
2. Restore the backed-up `.duckdb` file into `data/build/`.
3. Restart the `api` service.

Nothing else holds state: caches are keyed by `data_version`, and the shortlist
lives in each user's browser.
