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
   `docs/roles-validation.md` named about 100 real players with their minutes until
   2026-12-23. The names now go to `data/review/`, which is not committed. Older versions of
   the file are still in the public history (ADR 0007). Run `node scripts/check-history.mjs`
   before every push of new history.
3. **No data-bearing image files in git or a registry.** No image file built from real data
   is committed to git or pushed to a registry, except the 13 model charts in
   `data/ml/reports`, which show totals and no players (ADR 0007). Images the app renders on request (link
   previews and card downloads) carry the StatsBomb attribution and logo.
4. **No bulk or export endpoints.** API responses are capped (rows capped, truncation
   stated) and there is no "download all" route.
5. **Attribution.** The StatsBomb logo and attribution appear on every page and on the
   printed report (section 1.4).
6. **Kill switches.** `PUBLIC_DEMO=false` takes everything offline with one restart: the API
   answers 451 with no data on every route but `/health`, and every page shows a short
   notice. `REPLAY_ENABLED=false` stops only the match replay and the match moments; shot and
   pass maps still show single events, so it is not the answer to a takedown request. Steps:
   `docs/DEPLOY.md`.
7. **The database reaches the server privately**: copied straight to it, or inside an image in
   a private registry. Never through git or a public registry.

## StatsBomb logo

`apps/web/public/statsbomb-logo.png` is StatsBomb's own colour lockup (icon and wordmark, red
and grey, transparent background), shown unchanged and only scaled down. It is the file
`SB - Icon Lockup - Colour positive.png` from the `img/` folder of the `statsbomb/open-data`
repository (https://github.com/statsbomb/open-data, now served from `hudl/open-data`), 5885 by
943 px, resized to 780 by 125 px for the page.

Terms: section 1.4 above requires the logo. The repository README says: "If you publish, share
or distribute any research, analysis or insights based on this data, please state the data
source as StatsBomb and use our logo, available in our Media Pack"
(https://statsbomb.com/media-pack/). The file sits in the data repository for exactly this
use, so it is used here as attribution only: never recoloured, cropped, redrawn or used to
suggest StatsBomb endorses ScoutLens. Checked 2026-12-15.

It is drawn by `apps/web/components/layout/StatsBombLogo.tsx`, which the footer, the printed
report, the card image downloads and the link previews all use. The red mark has enough
contrast on both the dark board and the light whiteboard, so there is one file and no variant
per theme.

## Crowd sounds

The demo plays excerpts of field recordings from freesound.org, all published under Creative
Commons 0 (no conditions, credit not required; read on each recording's page):

| File in `apps/web/public/sounds` | Recording | Use |
|---|---|---|
| `goal.mp3` | "Goal!" by blaukreuz (https://freesound.org/s/189821) | A cheer as a goal goes in |
| `goal-erupt.mp3` | "19 Football Crowd - Reaction To Goal" by D.jones (https://freesound.org/s/528799) | The same |
| `goal-goool.mp3` | "Crowd screaming GOAL during the soccer game Mexico-Holland" by felix.blume (https://freesound.org/s/241630) | The same, and Leicester going top for good |
| `goal-applause.mp3` | "Crowd Cheer" by FoolBoyMedia (https://freesound.org/s/397434) | The same, a guess answered and the 1,000 seasons played |
| `build.mp3`, `build-swell.mp3` | "Chance" by blaukreuz (https://freesound.org/s/189823) | The crowd under a move |
| `build-rise.mp3` | "Reaction To Goal", as above | The same |

The two by blaukreuz are cut from the part before 28.0 s: the stadium music that starts there is not
covered by the recording's licence. From "Reaction To Goal" only the first 20.5 s are used, before
its crowd starts to sing. The other sounds are made in the browser.

## Facts the demo takes from elsewhere

The demo says what happened after the season (transfers, games played, honours) and a few facts
from during it that the data cannot show. They are our own short sentences in
`apps/web/lib/demo/real-life.ts`, each with a link to its source and the day it was read, and the
screen marks them "Not from ScoutLens data". The result card it draws is made from the data and
carries the StatsBomb logo like every other image.

## Other sources

| Source | Licence | Use | Safeguard |
|---|---|---|---|
| Wikidata | **CC0** (public domain dedication) | Date of birth by player, matched on name, country and club; then height (P2048), preferred foot (P8006) and nationality (P1532, else P27) for the same matched players | Ambiguous matches go to a review CSV; unknown stays NULL, as does any height, foot or nationality where Wikidata holds conflicting values; coverage % shown in the UI |
| openfootball (`openfootball/football.json`) | Public domain (the repository's own dedication; no restrictions stated) | Premier League 2015/16 results (`2015-16/en.1.json`), read only by `data:check` to compare scores and the final table with the built data | Never feeds a metric or the app. Cached under `data/raw/openfootball/` (gitignored). A mismatch or an unreachable file is a `warn`, and the hard-coded final table stays the authoritative check |
| Understat | No terms page found; `robots.txt` returns an error page | Optional adapter only | Off by default (`UNDERSTAT_ENABLED=1`), never in the public demo, never redistributed; "unverified" means "do not redistribute" |
| `statsbombpy`, `kloppy`, `socceraction`, `mplsoccer` | Open-source libraries | Learned from or used in tests and the eval notebook only | No code copied into the product |
