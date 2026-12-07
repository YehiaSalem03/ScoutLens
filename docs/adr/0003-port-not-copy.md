# ADR 0003: Port the skill's behaviour, copy no code

Status: accepted (2026-12-07). Decision D16.

## Context
The `dashboard-platform` skill ships Python/React assets (grounding, charts, periods). The
brief says to port, the repository is public, and the stack differs (NestJS, Next.js).

## Decision
Re-specify each behaviour as tests, then write fresh TypeScript. Nothing from the skill's
assets is copied. Where the brief and the skill disagree, the brief wins (see the table in
`docs/PLAN.md` section 1), except where both are kept (budget in USD and requests).

## Consequences
- Licence and provenance are clean for a public repo.
- Each asset is at most 300 lines of logic, so a suite re-specifying it is cheap and doubles
  as documentation.
- The Card envelope keeps the skill's `to_dict` keys exactly so behaviour stays comparable.
