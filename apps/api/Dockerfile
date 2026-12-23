# syntax=docker/dockerfile:1
#
# API image (node:24-slim, glibc: DuckDB ships glibc native binaries, PLAN.md D21).
# Build context is the REPO ROOT (see docker-compose.yml): the API bundles @scoutlens/shared
# from packages/shared at build time.
#
# Design position: no data enters the image. The DuckDB file arrives as a read-only volume
# (docs/DATA_LICENCES.md safeguard); the `api-with-data` variant is a later, private-only stage.

FROM node:24-slim AS build
RUN corepack enable
WORKDIR /repo
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
COPY packages/api-client/package.json packages/api-client/
COPY data/pipeline/package.json data/pipeline/
COPY evals/package.json evals/
COPY discovery/package.json discovery/
RUN pnpm install --frozen-lockfile --filter @scoutlens/api...
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN pnpm --filter @scoutlens/api build

FROM node:24-slim AS runtime
RUN corepack enable
WORKDIR /repo
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
COPY packages/api-client/package.json packages/api-client/
COPY data/pipeline/package.json data/pipeline/
COPY evals/package.json evals/
COPY discovery/package.json discovery/
# Production dependencies only: the shared package is bundled into dist, so it is a devDependency.
RUN pnpm install --frozen-lockfile --prod --filter @scoutlens/api...
COPY --from=build /repo/apps/api/dist apps/api/dist
# Where deploy/compose.yml mounts the AI ledger: a new named volume copies this owner.
RUN mkdir -p /ledger && chown node:node /ledger

ENV NODE_ENV=production \
    PORT=3001 \
    DATA_DIR=/data \
    DATA_SCOPE=pl1516 \
    TRUST_PROXY=false
USER node
WORKDIR /repo/apps/api
EXPOSE 3001
# Generous limits: on a small server the first answer can take seconds, and a failed start blocks
# the containers that wait for this one.
HEALTHCHECK --interval=15s --timeout=10s --start-period=60s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.PORT+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "dist/main.js"]

# ---------------------------------------------------------------------------------------------
# `api-with-data`: the runtime image PLUS the built DuckDB, for hosts with no volume (Cloud Run).
# PRIVATE ONLY (PLAN D20, docs/DATA_LICENCES.md safeguard 7): this image contains StatsBomb-derived
# data, so build it on your own machine or in your own private registry and never push it to a
# public one. It is not part of `docker compose up` and no CI job builds it.
#
# The database comes from a NAMED build context, not the main one: .dockerignore keeps data/ out
# of the normal context on purpose, and a named context is not filtered by it, so the only way
# data enters an image is this explicit flag:
#
#   docker build -f apps/api/Dockerfile --target api-with-data \
#     --build-context data=./data/build -t scoutlens-api-private .
#
# Build the database first: `pnpm data:build --scope=pl1516` (writes data/build/scoutlens.duckdb).
# Docker builds the LAST stage when --target is omitted, and that is this one, so docker-compose.yml
# pins `target: runtime` for the api service: a plain `docker compose build` can never bake data in.
# ---------------------------------------------------------------------------------------------
FROM runtime AS api-with-data
USER root
COPY --from=data --chown=node:node scoutlens.duckdb /data/build/scoutlens.duckdb
USER node
