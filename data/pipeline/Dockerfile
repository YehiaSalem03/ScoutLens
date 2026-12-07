# syntax=docker/dockerfile:1
#
# Pipeline image: a one-shot job that downloads StatsBomb Open Data (cached in the
# raw_cache volume), standardises it and builds the read-only DuckDB into the data volume.
#
# Design position: build context is the REPO ROOT (see docker-compose.yml) because the
# data_version hash reads packages/shared/src/tunables.ts (build/data-version.ts); without
# it the hash degrades to 'none' and a threshold change would not move the version.
# Runtime data never enters the image: it lives in volumes, so the image carries no
# StatsBomb data (licence safeguard, docs/DATA_LICENCES.md).
FROM node:24-slim

# pnpm version is pinned by the root package.json "packageManager" field.
RUN corepack enable
WORKDIR /repo

# Manifests first so the dependency layer is cached until a dependency changes.
# Every workspace manifest is copied: pnpm validates the lockfile against all of them.
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
COPY packages/api-client/package.json packages/api-client/
COPY data/pipeline/package.json data/pipeline/
COPY evals/package.json evals/
COPY discovery/package.json discovery/
RUN pnpm install --frozen-lockfile --filter @scoutlens/pipeline...

COPY packages/shared/src/tunables.ts packages/shared/src/metrics-catalog.ts packages/shared/src/
# Trained model exports (xG coefficients + ONNX, xT grid) the build applies; see apply-models/.
COPY data/ml/exports data/ml/exports
COPY data/pipeline data/pipeline

# One data directory, mounted as volumes (raw_cache at /data/raw, data at /data).
ENV DATA_DIR=/data \
    DATA_SCOPE=pl1516 \
    ENRICH_AGE=1
WORKDIR /repo/data/pipeline

# Build, then (non-fixture scopes only) enrich ages. Enrichment failure is not fatal:
# ages stay NULL and the reported coverage says so, which beats a stack that never starts.
CMD ["sh", "-c", "node src/cli.ts build && if [ \"$ENRICH_AGE\" = \"1\" ] && [ \"$DATA_SCOPE\" != \"fixture\" ]; then node src/enrich/wikidata-cli.ts || echo 'age enrichment skipped: ages stay NULL'; fi"]
