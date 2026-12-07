# ADR 0009: Vitest everywhere, NestJS through unplugin-swc

Status: accepted (2026-12-07). Decision D18.

## Context
The stack spans NestJS, Next.js, shared libraries and a pipeline. NestJS depends on
decorator metadata, which esbuild alone does not emit.

## Decision
Vitest in every package, `unplugin-swc` for the Nest packages (documented recipe), Testing
Library for components, Supertest for HTTP, Playwright for end-to-end, and pytest in
`data/ml`. Fixtures are synthetic (D19).

## Consequences
- One runner and one coverage format.
- SWC is a build-time dependency for API tests only.
- Pure logic is written test-first; hand-computed fixture tests back every metric.
