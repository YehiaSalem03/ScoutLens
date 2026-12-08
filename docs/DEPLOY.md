# Deploying ScoutLens

Two supported targets: **Google Cloud Run** (two services, scales to zero) and a **Docker Compose
VM** (one machine, for example Oracle Always Free). Render's free tier is a fallback only (512 MB,
sleeps after 15 minutes). This guide does not deploy anything: it needs your cloud account, so the
steps below are for you to run.

## The rule that shapes everything

The app serves statistics derived from StatsBomb Open Data. Any image that contains the built
database is data-bearing. **Build data-bearing images yourself (your machine or the VM) and keep
them in a private registry. Never push one to a public registry, and never commit the database.**
See `docs/DATA_LICENCES.md` (safeguard 7) and ADR 0007. The StatsBomb logo and attribution already
render in the footer of every page; do not remove them.

| Image | Contains data | Where it may live |
|---|---|---|
| `web` (`apps/web/Dockerfile`) | no | any registry |
| `api` (`apps/api/Dockerfile`, target `runtime`) | no (reads a mounted volume) | any registry |
| `api-with-data` (same Dockerfile, target `api-with-data`) | **yes** | private registry or the build host only |
| `pipeline` (`data/pipeline/Dockerfile`) | no (downloads at run time into a volume) | any registry |

## Environment

| Variable | Service | Value in production |
|---|---|---|
| `DATA_SCOPE` | api, pipeline | `pl1516` (default). Do not use `big4_1516` or `full` until `docs/DATA_EXPANSION.md` is done. |
| `DATA_DIR` | api, pipeline | `/data` (the images already set it) |
| `PORT` | api, web | api `3001`, web `3000` (pass `--port` on Cloud Run) |
| `TRUST_PROXY` | api | `true` behind Cloud Run or a reverse proxy, so rate limits see the client IP |
| `CORS_ORIGINS` | api | the public web origin; the browser only calls `/api/*` on the web origin, so this is a safety net |
| `DOCS_ENABLED` | api | `false` in production (hides Swagger) |
| `LOG_LEVEL` | api | `info` |
| `DUCKDB_MEMORY_LIMIT` | api | `1GB` (give the container at least 2 GiB) |
| `API_URL` | web | the API's address **as the web container reaches it**; a build argument, also set as runtime env by the Dockerfile |

LLM keys (`GROQ_API_KEY`, `GEMINI_API_KEY`) are for the AI layer, which is not built yet. Leave them
unset: every card on the team and player screens is deterministic and does not need them.

## Option A: Google Cloud Run

Needs a Google Cloud project with billing enabled (the free tier covers a demo, but a billing
account is still required). Replace `PROJECT`, `REGION` and `REPO`.

1. Enable the services and create a **private** Artifact Registry repository:

   ```sh
   gcloud services enable run.googleapis.com artifactregistry.googleapis.com
   gcloud artifacts repositories create REPO --repository-format=docker --location=REGION
   gcloud auth configure-docker REGION-docker.pkg.dev
   ```

2. Build the database locally and check it (about 1.2 GB downloaded once):

   ```sh
   pnpm i
   pnpm data:build --scope=pl1516
   pnpm data:check --scope=pl1516
   ls -lh data/build/scoutlens.duckdb
   ```

3. Build the API image with the database baked in. The database enters through the named build
   context `data`, because `.dockerignore` keeps `data/` out of the normal context on purpose:

   ```sh
   docker build -f apps/api/Dockerfile --target api-with-data \
     --build-context data=./data/build \
     -t REGION-docker.pkg.dev/PROJECT/REPO/scoutlens-api:v1 .
   docker push REGION-docker.pkg.dev/PROJECT/REPO/scoutlens-api:v1
   ```

   `gcloud run deploy --source` is not used here: it builds in Cloud Build without the named
   context, so the database would be missing.

4. Deploy the API. It is read-only and holds no state, so keep it small and capped:

   ```sh
   gcloud run deploy scoutlens-api \
     --image REGION-docker.pkg.dev/PROJECT/REPO/scoutlens-api:v1 \
     --region REGION --port 3001 --memory 2Gi --cpu 1 \
     --min-instances 0 --max-instances 2 --allow-unauthenticated \
     --set-env-vars DATA_SCOPE=pl1516,TRUST_PROXY=true,DOCS_ENABLED=false,DUCKDB_MEMORY_LIMIT=1GB
   ```

   Note the service URL it prints (`https://scoutlens-api-....run.app`). The API is public because
   the web service calls it with plain `fetch`; making it private would need identity tokens, which
   the web app does not send. Its rate limits and row caps are the protection, and there is no
   bulk-export route.

5. Build and deploy the web service. `API_URL` is a build argument because the `/api/*` rewrite is
   baked into the Next build; pass the API URL from step 4:

   ```sh
   docker build -f apps/web/Dockerfile --build-arg API_URL=https://scoutlens-api-XXXX.run.app \
     -t REGION-docker.pkg.dev/PROJECT/REPO/scoutlens-web:v1 .
   docker push REGION-docker.pkg.dev/PROJECT/REPO/scoutlens-web:v1
   gcloud run deploy scoutlens-web \
     --image REGION-docker.pkg.dev/PROJECT/REPO/scoutlens-web:v1 \
     --region REGION --port 3000 --memory 512Mi \
     --min-instances 0 --max-instances 2 --allow-unauthenticated
   ```

6. Set the API's `CORS_ORIGINS` to the web URL:

   ```sh
   gcloud run services update scoutlens-api --region REGION \
     --update-env-vars CORS_ORIGINS=https://scoutlens-web-XXXX.run.app
   ```

Cold starts: with `--min-instances 0` the first request after idle takes a few seconds (DuckDB opens
the file). Set `--min-instances 1` on the API for a live demo.

## Option B: Docker Compose on a VM

Works on any Linux VM with Docker and about 8 GB of disk (raw cache 1.2 GB for `pl1516`, plus the
database). The data never leaves the VM, so no registry is involved.

1. Install Docker, clone the repository, and create `.env` from `.env.example`
   (`DATA_SCOPE=pl1516`).
2. Start the stack. The `pipeline` one-shot downloads and builds the data into the `data` volume
   (first run only; it is a no-op when nothing changed), then `api`, then `web` start:

   ```sh
   docker compose up --build -d
   docker compose logs -f pipeline      # watch the download; ends with the 380/380 coverage line
   curl http://localhost:3001/health    # returns data_version
   ```

   Quick check without the download: `DATA_SCOPE=fixture docker compose up --build`.

3. Expose only the web port. In `docker-compose.override.yml` on the VM, drop the API's published
   port and put a TLS reverse proxy in front of `web` (3000), for example Caddy with
   `scoutlens.example.com { reverse_proxy localhost:3000 }`:

   ```yaml
   services:
     api:
       ports: !reset []
       environment:
         TRUST_PROXY: 'true'
         DOCS_ENABLED: 'false'
         CORS_ORIGINS: https://scoutlens.example.com
   ```

   The web container reaches the API at `http://api:3001` on the Compose network, which is the
   `API_URL` build argument in `docker-compose.yml`.

4. To refresh data after a pipeline change, run `docker compose run --rm pipeline` and restart
   `api`; the new `data_version` changes every cache key.

## After deploying

- `GET <api>/health` returns a `data_version` and the web home page lists players.
- The footer shows the StatsBomb logo and attribution text on every page.
- A team page (`/teams/<id>`) shows the headline figure and the goal-difference waterfall.
- `docker history` / the registry listing confirms the `api-with-data` image is only in your
  private registry (`gcloud artifacts docker images list REGION-docker.pkg.dev/PROJECT/REPO`).
- Kill switches from `docs/DATA_LICENCES.md` (`PUBLIC_DEMO`, `REPLAY_ENABLED`) arrive with the
  features they guard.

## What this guide does not cover

Custom domains, billing alerts and budgets (set a budget alert before making the service public),
and the AI layer's secrets. The deployment itself is left to you because it needs your account.
