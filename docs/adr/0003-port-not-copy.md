# ADR 0003: Port behaviour from earlier work, copy no code

Status: accepted (2026-12-07).

## Context
An earlier dashboard toolkit (Python and React) already did grounding, chart cards and period
rules. This repository is public and its stack differs (NestJS, Next.js).

## Decision
Re-specify each behaviour as tests, then write fresh TypeScript. None of the toolkit's code is
copied. Where the toolkit and this project's requirements disagree, the requirements win, except
where both are kept (a budget in USD and in requests).

## Consequences
- Licence and provenance are clean for a public repo.
- Each ported piece is at most 300 lines of logic, so a suite re-specifying it is cheap and doubles
  as documentation.
- The Card envelope keeps the toolkit's `to_dict` keys exactly so behaviour stays comparable.
