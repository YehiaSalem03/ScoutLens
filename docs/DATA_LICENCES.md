# Data licences and safeguards

ScoutLens is built on StatsBomb Open Data. This file records what the licence says, what we
did about it, and the one decision that carries real risk.

## StatsBomb Public Data User Agreement

Source: the agreement PDF in the `statsbomb/open-data` repository (`LICENSE.pdf`), read on
2026-12-07. Quoted verbatim:

> **1.2.** The User may not:
> **1.2.1.** edit, distort, distribute, reproduce, sell or in any way provide the data to any
> external or third party;

> **1.4.** The User is required to accredit any publication of analysis formed from
> StatsBomb Data with the StatsBomb brand logo.

> **7. Intellectual Property Rights.** The User acknowledges and agrees that all data
> provided through the Service, is the property of StatsBomb. The User shall, except as
> expressly permitted herein, shall not modify, translate, transfer, distribute, license,
> sell or otherwise exploit for any purposes whatsoever any data, content or third party
> submissions or other proprietary rights not owned by the User: (i) without the express
> prior written consent of StatsBomb, and (ii) in any way that violates any third party
> right.

Two more clauses shape the design. Section 1.2.2 forbids using the data or derived
analysis commercially ("commercially exploit the data or any analysis derived from the use
of the Service"), so ScoutLens is a free, non-commercial portfolio project. Section 2.1
reserves StatsBomb's right to withhold the service at any time, so the app keeps no
dependency on the live repository after a local build.

## Posture and the risk we accepted

**Decision (owner, 2026-12-07): run a public demo without asking StatsBomb first.** A public
demo that serves derived statistics sits close to the line drawn by 1.2.1 and 7: the app
shows analysis of the data, not the data, but a reader could argue that "provide the data to
any external or third party" reaches API responses. This is a recorded risk (low to medium
likelihood, high impact: a takedown), not a legal opinion. See ADR 0007.

## Technical safeguards (enforced, not aspirational)

1. **No StatsBomb data in git.** `data/raw`, `data/build`, `data/review`, `*.duckdb`,
   `*.duckdb.wal` and `*.parquet` are gitignored. Test fixtures are **synthetic**, written
   by hand in StatsBomb's format and labelled synthetic.
2. **No real-data excerpts anywhere in the repo.** `discovery/samples/` holds counts and
   field-name lists only (the probe is written so it cannot emit a row). The xG report
   publishes numbers only, no raw rows.
3. **No data-bearing image files in git or a registry.** No image file built from real data
   is committed to git or pushed to a registry. Images the app renders on request (link
   previews and card downloads) carry the StatsBomb attribution and logo.
4. **No bulk or export endpoints.** API responses are capped (rows capped, truncation
   stated) and there is no "download all" route.
5. **Attribution.** The StatsBomb logo and attribution appear on every page and on the
   printed report (section 1.4).
6. **Kill switches.** `REPLAY_ENABLED` and `PUBLIC_DEMO` environment flags switch the most
   data-dense features off in minutes.
7. **Data-bearing images are built privately** (private Artifact Registry or on the host),
   never pushed to a public registry.

## Other sources

| Source | Licence | Use | Safeguard |
|---|---|---|---|
| Wikidata | **CC0** (public domain dedication) | Date of birth by player, matched on name, country and club; then height (P2048), preferred foot (P8006) and nationality (P1532, else P27) for the same matched players | Ambiguous matches go to a review CSV; unknown stays NULL, as does any height, foot or nationality where Wikidata holds conflicting values; coverage % shown in the UI |
| openfootball (`openfootball/football.json`) | Public domain (the repository's own dedication; no restrictions stated) | Premier League 2015/16 results (`2015-16/en.1.json`), read only by `data:check` to compare scores and the final table with the built data | Never feeds a metric or the app. Cached under `data/raw/openfootball/` (gitignored). A mismatch or an unreachable file is a `warn`, and the hard-coded final table stays the authoritative check |
| Understat | No terms page found; `robots.txt` returns an error page | Optional adapter only | Off by default (`UNDERSTAT_ENABLED=1`), never in the public demo, never redistributed; "unverified" means "do not redistribute" |
| `statsbombpy`, `kloppy`, `socceraction`, `mplsoccer` | Open-source libraries | Learned from or used in tests and the eval notebook only | No code copied into the product |
