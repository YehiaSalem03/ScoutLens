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

ENV NODE_ENV=production \
    PORT=3001 \
    DATA_DIR=/data \
    DATA_SCOPE=pl1516 \
    TRUST_PROXY=false
USER node
WORKDIR /repo/apps/api
EXPOSE 3001
HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.PORT+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "dist/main.js"]
