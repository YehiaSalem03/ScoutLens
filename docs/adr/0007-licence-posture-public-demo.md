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

## Consequences
- A takedown request can be met in minutes by flipping flags or removing the deployment.
- Nothing here is legal advice. The project stays free and non-commercial (section 1.2.2).
