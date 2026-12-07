# ADR 0001: Monorepo with pnpm workspaces and Turborepo

Status: accepted (2026-12-07). Decision D7.

## Context
Four TypeScript packages share one set of zod contracts (`packages/shared`), plus a Python
workspace and a data pipeline. The build graph is `shared` then `api` and `web`.

## Decision
One repository, pnpm workspaces, and a minimal `turbo.json` (build, lint, typecheck, test)
with the local cache and `actions/cache` in CI. No remote cache.

## Consequences
- Contracts change in one place and every consumer fails typecheck at once.
- CI reuses unchanged task outputs, which pays back the roughly 30 minutes of setup.
- pnpm workspaces alone would work, only slower in CI. We accept one more config file.
- Tool versions live in the `pnpm-workspace.yaml` catalog.
