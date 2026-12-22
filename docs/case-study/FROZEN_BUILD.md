# The frozen build

A second copy of ScoutLens that has only seen the 190 Premier League 2015/16 matches played before 1 January 2016. The case study makes its picks from this copy, by the rules in [PROTOCOL.md](PROTOCOL.md).

This page covers how to run it, what stops later matches leaking in, and how much weaker its models are. It has model-level figures only. No player's ranking, percentile or similar players were looked at while building it.

## Run it

The season must already be in `data/raw`, and `data/build` must hold the normal build.

```
node scripts/heavy.mjs -- pnpm data:frozen
node scripts/heavy.mjs -- pnpm data:frozen:verify
```

- `data:frozen` builds everything, checks it, and compares the models with the full-season ones. It takes about 10 minutes.
- `data:frozen:verify` proves that no later match reached the result. It takes about 10 minutes more, and only accepts a build made from the current commit.

Neither has options, so two runs of the same commit do the same thing.

Everything is written to `data/frozen/`, which git ignores:

| Path | Holds |
|---|---|
| `build/` | Parquet files and `scoutlens.duckdb` |
| `ml/exports/`, `ml/reports/` | The frozen models and their own reports |
| `frozen.json` | Settings, git commit, model ids and table counts |
| `comparison.json` | The comparison below, in full |

`frozen.json` is deleted first and written only after every check passes. If it is missing, the build is unfinished: do not use it.

## Settings

They live in `data/pipeline/config/frozen.ts` and come from section 2 of the rules. The app's own values are not changed.

| Setting | App | Frozen |
|---|---|---|
| Minutes needed for a percentile | 900 | 450 |
| Smallest percentile pool | 20 | 20 |
| Minutes needed in each half, similarity | 450 | 225 |

The build also fixes three choices to what the app ships, because the rules allow no new model selection: logistic regression for xG, noise-whitened cosine for similarity, and the 43 metrics that have priors. A fresh choice on half a season would have picked XGBoost for xG. For similarity it would have picked the same method.

The frozen database is built on one thread. DuckDB otherwise adds numbers up in a different order each time, which changes the last bits of a sum. In a first run that was enough to swap the percentiles of two players who were almost exactly level on one metric. On one thread, every run gives the same picks.

The event file it is built from is written on one thread too. That was added when the leak test failed on the rerun for the case study, before any result was seen. The file held the same events in the same order, but split into different blocks, and that alone changed the last bits of xG chain and xG buildup. The fit of their priors turned that into differences of up to 0.00002. It was not a leak: the untouched data gave the same differences from one run to the next. The tolerance of the test was not changed.

Two things follow from the rules and are worth knowing:

- **Reliability** still asks for 450 minutes in each half, so it rests on fewer players than in the app.
- **Ages are blank.** No rule uses age.

## How it is built

1. Cut the match list at the freeze date, before any match file is opened. Stop unless exactly 190 matches are left.
2. Fit xG, xGOT, xT and VAEP on those matches.
3. Build the database with those four models.
4. Fit the priors, similarity and roles from that database.
5. Build the final database with all seven models.
6. Run the checks and write `frozen.json`.
7. Compare with the full-season models. This reads later matches, so it runs last and nothing from it goes back.

## What stops a leak

**On every run**
- No table holds a match on or after the freeze date.
- Each model reports how many matches, shots, passes or players it was fitted on, and that must equal what the frozen database holds. Similarity is the exception. Its 307 players matched a separate count for this run, but the command does not check that number.
- No frozen model may have the same id as the app's model.
- Percentile pools must be the sizes given in the rules: 24, 59, 56, 64, 75 and 39 players.
- `data/build`, the committed models and reports, and `docs/roles-validation.md` must be byte for byte the same before and after.

**In the test suite**, on made-up matches dated 31 December and 1 January
- Changing, breaking or deleting the January match leaves every table identical.
- Changing the December match does not, so the test is able to fail.

**On the real data**

`data:frozen:verify` copies the raw data, gives all 190 later matches wrong scores and unreadable event files, and runs the whole build again. The result was identical: all 31 tables were unchanged, and no number in any model file differed.

The same test was then run once more with the normal build moved away and all 40,714 numbers in the committed models and reports scrambled. The result was identical again, so the frozen build takes no number from the full-season models. This was a one-off and is not part of the command.

## How much weaker the frozen models are

Each model's own report scores it on its own held-out matches, and those differ between the two versions. So where a model makes a prediction, both versions were scored on the same second-half matches, which neither was trained on. Intervals are 95% and come from resampling whole matches. For log loss and Brier score, lower is better.

| Model | Scored on | Measure | Frozen | Full season | Frozen minus full |
|---|---|---|---|---|---|
| xG | 1,253 shots, 45 matches | Log loss | 0.2748 | 0.2703 | +0.0046 [-0.0007, +0.0098] |
| | | Brier | 0.0786 | 0.0772 | +0.0015 [-0.0002, +0.0032] |
| | | AUC | 0.770 | 0.772 | -0.002 [-0.013, +0.010] |
| xGOT | 389 shots on target, 45 matches | Log loss | 0.4801 | 0.4812 | -0.0011 [-0.0142, +0.0131] |
| | | Brier | 0.1608 | 0.1601 | +0.0007 [-0.0046, +0.0060] |
| | | AUC | 0.810 | 0.804 | +0.006 [-0.006, +0.017] |
| VAEP, scoring | 417,578 actions, 190 matches | Log loss | 0.04557 | 0.04524 | +0.00033 [+0.00012, +0.00053] |
| VAEP, conceding | 417,578 actions, 190 matches | Log loss | 0.01466 | 0.01437 | +0.00029 [+0.00018, +0.00040] |

- **xG** looks slightly worse, but the interval includes zero, so these 45 matches cannot settle it. The frozen model expects too few goals here: it gives an average shot 0.089, against 0.095 scored. The full-season model gives 0.099.
- **xGOT** shows no measurable difference. With 389 shots the interval is wide, so this does not show that the two are equal.
- **VAEP** is worse, and the interval rules out zero. The gap is small: log loss is 0.7% higher for scoring and 2.0% higher for conceding.
- **Penalties** are the largest change in a single value. The frozen model rates a penalty at 0.862 xG and the full-season model at 0.787, because the frozen one learned from 29 penalties and the other from 61. Any figure that includes penalties carries this.

The full-season VAEP score uses, for each match, the version of the model that was fitted without it.

### Models with no prediction to score

These figures describe the two versions side by side. They are **not like for like**, because each comes from its own matches and players.

| Model | Figure | Frozen | Full season |
|---|---|---|---|
| xT | Moves the grid was fitted on | 323,467 | 645,570 |
| Priors | Error removed, fitted on odd matches and tested on even | 27.7% [24.2%, 30.1%] | 26.2% [23.9%, 28.1%] |
| Priors | 80% ranges that held the even-match value | 81.0% | 82.1% |
| Similarity | Same player found in the top 5, 225 minutes per half | 54.9% of 307 | 67.0% of 332 |
| Similarity | Same player found in the top 5, 450 minutes per half | 68.5% of 216 | 69.0% of 321 |

- **xT:** the two grids agree closely. Their correlation is 0.998, and the largest gap in any cell is 0.017.
- **Priors:** the gain is about the same. Half a season is noisier, so there is more error for a prior to remove. A similar gain does not mean the frozen figures are as accurate.
- **Similarity is where half a season costs most.** At the frozen setting it finds the same player in 55% of cases, against 69% at the app's setting. Among players with at least 450 minutes in each half, the two versions are level, so the drop is mostly in players with less playing time. Trust their similar-player results less.
- **Similarity still beats plain cosine** on frozen data, by 7.2 points [3.4, 10.4].

Roles, for description only, since the rules do not use them. Stability runs from 0 (random) to 1 (the same groups every time).

| Position | Roles, frozen | Roles, full | Stability, frozen | Stability, full |
|---|---|---|---|---|
| CB | 3 | 3 | 0.77 | 0.71 |
| FB | 4 | 3 | 0.43 | 0.64 |
| DM/CM | 3 | 3 | 0.56 | 0.59 |
| AM/W | 6 | 5 | 0.53 | 0.47 |
| ST | 3 | 3 | 0.81 | 0.78 |
| GK | none | 3 | | 0.90 |

The 24 goalkeepers could not be split into roles of at least 6 players, so they have none. Frozen roles have neutral names, because the app's names were written by someone looking at the full season.

## Limits

- The models keep the app's methods and settings, and those were chosen on the full season. The rules ask for this. It means the frozen build knows nothing about later matches, but the way it works was picked by someone who had seen them.
- The comparison covers one league and one season.
