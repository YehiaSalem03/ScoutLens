# ADR 0007: Licence posture, public demo with technical safeguards

Status: accepted (2026-12-07). Planning decision 2; D19, D20.

## Context
StatsBomb's agreement (sections 1.2.1, 1.4, 7) forbids distributing or providing the data to
third parties and requires the logo on published analysis. The owner declined to ask
StatsBomb first and chose a public demo.

## Decision
Run the public demo, accept the recorded takedown risk (`docs/DATA_LICENCES.md`,
`docs/PLAN.md` section 11), and enforce safeguards in code: no data in git, synthetic
fixtures only (D19), no data-bearing images, no bulk or export endpoints, capped responses,
logo and attribution on every page and the report, `REPLAY_ENABLED` and `PUBLIC_DEMO`
flags. Data-bearing images are built privately and never pushed to a public registry (D20).

## Amendment (2026-12-15): safeguard 3 reworded
Safeguard 3 said "no images pushed". That would have ruled out link previews and card
downloads, which the app renders from derived statistics when a person asks for them. The
rule is now narrower and says what it was protecting: no image file built from real data is
committed to git or pushed to a registry, and every image the app renders on request carries
the StatsBomb attribution and logo (section 1.4). The recorded takedown risk is unchanged.

## Amendment (2026-12-23): model charts, the roles document and the takedown switch
**The 13 charts in `data/ml/reports` are an exception to safeguard 3.** They were drawn from real
data and are already public. They show model quality in totals (calibration, feature importance and
similar), name no player and cannot be turned back into data. They stay. Any other committed image
built from real data still breaks the rule.

**The roles document no longer names players.** `docs/roles-validation.md` was public with about 100
real players and their minutes, against safeguard 2. The names now go to an uncommitted file. The
owner chose to fix this from now on and not to rewrite the history, so old versions still show them.

**`PUBLIC_DEMO` now exists.** This ADR had promised it, but nothing read it. When it is false, every
API route except `/health` answers 451 with no data. The check runs before every route, so a new
route is covered without any extra work, and a test walks all of them. The switch covers everything
and not only replay, because shot and pass maps show single events too.

## Consequences
- A takedown request can be met in minutes with `PUBLIC_DEMO=false` and a restart. The database must
  then be deleted from the server as well.
- Nothing here is legal advice. The project stays free and non-commercial (section 1.2.2).
