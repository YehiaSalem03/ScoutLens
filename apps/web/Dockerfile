# syntax=docker/dockerfile:1
#
# Web image (Next.js standalone, node:24-slim). Build context is the REPO ROOT (docker-compose.yml)
# because the app transpiles @scoutlens/shared and @scoutlens/api-client from the workspace.
#
# Design position: API_URL is a BUILD argument. next.config.mjs bakes the `/api/*` rewrite into the
# routes manifest at build time, so the API's address on the Compose network must be known here.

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
RUN pnpm install --frozen-lockfile --filter @scoutlens/web...
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY packages/api-client packages/api-client
COPY apps/web apps/web
ARG API_URL=http://api:3001
# The public address, for the absolute links in link previews; pages built here keep it.
ARG SITE_URL=http://localhost:3000
ENV API_URL=${API_URL} SITE_URL=${SITE_URL} NEXT_TELEMETRY_DISABLED=1
RUN pnpm --filter @scoutlens/web build

FROM node:24-slim AS runtime
WORKDIR /repo
# Server components call the API at RUNTIME with process.env.API_URL (the /api/* rewrite is the
# only thing baked at build time), and ENV does not cross stages: without this the server-rendered
# pages would call http://localhost:3001 inside the web container and show "API down".
ARG API_URL=http://api:3001
ARG SITE_URL=http://localhost:3000
ENV API_URL=${API_URL} \
    SITE_URL=${SITE_URL} \
    NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
COPY --from=build /repo/apps/web/.next/standalone ./
COPY --from=build /repo/apps/web/.next/static apps/web/.next/static
COPY --from=build /repo/apps/web/public apps/web/public
USER node
WORKDIR /repo/apps/web
EXPOSE 3000
# Generous limits: on a small server the first answer can take seconds, and a failed start blocks
# the containers that wait for this one.
HEALTHCHECK --interval=15s --timeout=10s --start-period=60s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.PORT+'/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "server.js"]
