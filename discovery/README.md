# Discovery

Read-only probes of the upstream data. The findings they produced are in
`docs/statsbomb-findings.md`.

```bash
pnpm discovery:probe                                   # PL 2015/16: counts + one-match census
pnpm --filter discovery probe -- --comps 2/27 --summary-only
pnpm discovery:probe -- --comps 2/27,11/27,12/27,7/27,55/282,43/106 --all-competitions
```

`probe_statsbomb.ts` runs on Node 24 directly (native type stripping). It needs no
credentials: the data is public on `raw.githubusercontent.com`.

## What it writes

`discovery/samples/*.json`: **counts and field-name summaries only.** StatsBomb's licence
(`docs/DATA_LICENCES.md`) forbids redistributing the data, so the probe is written so it
cannot emit an event, a lineup row, a player name or a coordinate. Every number in the
findings document can be re-derived by re-running the probe.

| File                        | Holds                                                                                 |
| --------------------------- | ------------------------------------------------------------------------------------- |
| `competitions-summary.json` | Number of competition-seasons, how many have `match_available_360`                    |
| `matches-<cid>-<sid>.json`  | Match and team counts, null `data_version`, status counts, the two-thirds-of-max rule |
| `census-match-<id>.json`    | Field-presence counts for one match's events and lineups                              |

The comparable probe for Understat (`probe_understat.ts`) is added with the optional
adapter in Phase 6e.
