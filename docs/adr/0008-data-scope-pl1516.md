# ADR 0008: Develop on Premier League 2015/16, expand by configuration

Status: accepted (2026-12-07). Planning decision 1; D10.

## Context
Full league seasons exist only for 2015/16 (PL 380, La Liga 380, Serie A 380, Ligue 1 377).
The full target set is about 5 GB of raw JSON.

## Decision
Scopes `fixture` (CI), `pl1516` (**default**), `big4_1516` and `full`, chosen by
`DATA_SCOPE`. No command, compose file or CI job defaults to a larger scope. The code
handles several competitions from day one (fixture B has two synthetic competitions), so
expansion is a config change and a rebuild following `docs/DATA_EXPANSION.md`. 360 data is
not ingested in v1.

## Consequences
- Fast loops: 380 matches, about 1.2 GB.
- Multi-competition features degrade honestly with one competition (similarity filter
  disabled, adjustment slider hidden) and switch on when `/meta` reports more than one.
- Models and thresholds tuned on PL alone are re-checked at expansion.
