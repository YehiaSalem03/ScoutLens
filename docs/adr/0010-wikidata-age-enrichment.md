# ADR 0010: Player age from Wikidata, unknown stays unknown

Status: accepted (2026-12-07). Planning decision 4.

## Context
StatsBomb lineups have no birth date (0 of 36 players in the one-match sample), but age
matters for scouting.

## Decision
Enrich from Wikidata (CC0) by matching on full name, country and club. A single confident
match fills `birth_date`; an ambiguous match goes to `data/review/*.csv` (gitignored) for
review; no match leaves age NULL. A reviewed mapping file records manual decisions. The UI
shows the coverage % wherever age is filtered or displayed.

Changed 2026-12-25: a player with a recorded club is matched only when that club is on the
Wikidata item. Name and country alone picked a namesake, because labels are matched exactly
and the right item had no accent in its label. The lookup now also asks for the unaccented
name and reads past clubs. A player with no recorded club (an unused substitute) can still
match on name and country.

## Consequences
- Age is never guessed, and a wrong match is treated as worse than a missing one.
- The enrichment step is tested against recorded synthetic SPARQL responses, not the live
  endpoint.
- Coverage numbers are recorded in `docs/statsbomb-findings.md` after the first build.
