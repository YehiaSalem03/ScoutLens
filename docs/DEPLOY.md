# Deploying ScoutLens

Nothing here has been put online yet. These are the launch steps. They need accounts with the host and, optionally, the AI providers.

**The short version:** one small free server at Oracle, running three containers. If Oracle has no server to give you, use Google Cloud Run instead.

## The rule that shapes everything

The app shows statistics made from StatsBomb Open Data. **The database, and any image that contains it, must never reach git or a public registry** ([DATA_LICENCES.md](DATA_LICENCES.md), [ADR 0007](adr/0007-licence-posture-public-demo.md)). Keep the StatsBomb logo on every page.

| Image | Holds data? | Where it may go |
|---|---|---|
| `web` | No | Anywhere |
| `api`, target `runtime` | No. It reads a folder on the server | Anywhere |
| `api`, target `api-with-data` | **Yes** | The build machine or a private registry only |

## Which host

Prices were read on 23 December 2026. Check them again before you sign up.

| Option | Cost | Does it sleep? | Verdict |
|---|---|---|---|
| **Oracle Always Free server** (ARM) | 0 | No | **Use this** |
| **Cloud Run**, one service, kept awake by a timer | About 0 inside the free allowance. Needs billing switched on | Sometimes. A cold start takes seconds | **If Oracle has no server** |
| Cloud Run with an instance always on | About $29 a month | No | Not free |
| Small paid server (netcup, 4 GB) | About €8 to 10 a month | No | Best if you decide to pay. Same steps as Oracle |
| Render free | 0 | After 15 minutes, then about a minute to wake | No: a first click would wait |
| Northflank, Koyeb, Hugging Face free plans | 0 | Varies | No: too small, not for production, or Docker is not free |

Oracle's risks:

- Sign-up needs a card, and free ARM servers are often out of stock.
- **Oracle may take back a server that looks idle.** That means processor, network and memory were all under 20% for 7 days. So ask for a small server that the app really fills, not the biggest free one.

## Before any launch

1. **Scan the history.** This compares every version of every file with your real database, and takes about a minute:

   ```sh
   node scripts/check-history.mjs main
   ```

   It must end with "No problem found". It also lists files that name real players, for you to judge. Three are known: `docs/roles-validation.md` (old versions only), `docs/case-study/WRITEUP.md` and `packages/shared/src/names.test.ts`.
2. **Push `main` only.** Other local branches are not meant for the public repository.
3. **Wait for CI to pass** on GitHub.
4. **Choose the AI setting** ([below](#the-ai-chat)).
5. **Choose the address.** A free name from DuckDNS works, or a subdomain of a domain you own.

## The database

The server never downloads or builds data. One file is built on another machine (the "local machine" below) and copied over.

Build it as [case-study/RUN.md](case-study/RUN.md) describes, so the case study results are inside. Then check it:

```sh
pnpm data:check --scope=pl1516
node -e "console.log(require('fs').statSync('data/build/scoutlens.duckdb').size)"
```

It is about 218 MB. Without `case-study.json` in `data/build`, the build leaves the case study empty.

## Option A: a server (Oracle, or any Linux machine)

Three containers run from [`deploy/compose.yml`](../deploy/compose.yml): Caddy, which handles HTTPS, then the web app, then the API. **Only Caddy can be reached from the internet.**

### 1. Create the server

- Shape `VM.Standard.A1.Flex`, **1 core and 4 GB**, Ubuntu, 50 GB disk.
- In the network's security list, allow TCP 80 and 443 from anywhere. The default list allows only SSH.
- Oracle warns against using UFW on its Ubuntu images. You do not need it: Docker's open ports skip the server's own firewall, so the security list is what protects it.
- Point your address at the server's public IP.

Why 4 GB: with the real database, the containers used 0.34 GB after starting and 0.85 GB after 318 page views. The API peaked at 0.54 GB and the web app at 0.39 GB. Look at Oracle's memory graph after a few days. If it stays under 20%, reduce the server to 3 GB.

### 2. Install and configure

Install Docker from [its Ubuntu guide](https://docs.docker.com/engine/install/ubuntu/), then:

```sh
git clone https://github.com/YehiaSalem03/ScoutLens.git && cd ScoutLens
sudo mkdir -p /srv/scoutlens/data/build && sudo chown -R "$USER" /srv/scoutlens
cp deploy/.env.example deploy/.env && chmod 600 deploy/.env
nano deploy/.env
```

`SITE_URL` (with `https://`, no slash at the end) and `AI_ENABLED` have no default. The stack refuses to start without them.

### 3. Copy the database

On the local machine:

```sh
cd data/build
sha256sum scoutlens.duckdb > scoutlens.duckdb.sha256
scp scoutlens.duckdb scoutlens.duckdb.sha256 ubuntu@SERVER:/srv/scoutlens/
```

On the server:

```sh
cd /srv/scoutlens && sha256sum -c scoutlens.duckdb.sha256
chmod 644 scoutlens.duckdb && mv scoutlens.duckdb data/build/
```

The answers prepared for the suggested questions are a separate file, named after the data version. Without it those questions use the AI, or its built-in text when the AI is off. They are used only while `AI_ENABLED=true`.

```sh
ssh ubuntu@SERVER mkdir -p /srv/scoutlens/data/ai_answers
scp ../ai_answers/*.json ubuntu@SERVER:/srv/scoutlens/data/ai_answers/
```

### 4. Start it

```sh
cd ~/ScoutLens
docker compose -f deploy/compose.yml up -d --build --wait
```

If the web build runs out of memory, give the server 8 GB for the build and reduce it afterwards.

### Updating

| Change | Do this |
|---|---|
| New code | `git pull`, then the start command again |
| New database | Copy it as in step 3, but first `cp data/build/scoutlens.duckdb previous.duckdb`. Then `docker compose -f deploy/compose.yml restart api` |
| Go back to older code | `git checkout COMMIT`, then the start command |
| Go back to the older database | `mv previous.duckdb data/build/scoutlens.duckdb`, then restart `api` |
| A setting in `deploy/.env` | `docker compose -f deploy/compose.yml up -d --wait` |

`SITE_URL` is also built into the web image, so changing it needs `--build`.

## Option B: Cloud Run

**The steps in this section have not been run.** Only the design was tested locally: both containers sharing one `localhost`, with the database inside the image.

Web and API run as two containers in **one** service. Only the web container is public, and the rate limits work as they do on a server.

- The database goes to Google inside an image, in a **private** Artifact Registry. Never make that repository public.
- Billing must be on. **A Google budget alert only sends an email. It does not stop spending.**
- Nothing is saved between restarts, so the AI's daily count starts again each time the service restarts. If you use a paid AI key here, set the limit at Google too.

```sh
R=REGION-docker.pkg.dev/PROJECT/REPO
gcloud services enable run.googleapis.com artifactregistry.googleapis.com
gcloud artifacts repositories create REPO --repository-format=docker --location=REGION
gcloud auth configure-docker REGION-docker.pkg.dev

docker build -f apps/api/Dockerfile --target api-with-data \
  --build-context data=./data/build -t $R/api:v1 .
docker build -f apps/web/Dockerfile --build-arg API_URL=http://localhost:3001 \
  --build-arg SITE_URL=https://YOUR-ADDRESS -t $R/web:v1 .
docker push $R/api:v1 && docker push $R/web:v1
```

Save this as `service.yaml` outside the repository:

```yaml
apiVersion: serving.knative.dev/v1
kind: Service
metadata:
  name: scoutlens
spec:
  template:
    metadata:
      annotations:
        autoscaling.knative.dev/maxScale: '1' # limits are counted in memory, so one instance only
        run.googleapis.com/startup-cpu-boost: 'true'
        run.googleapis.com/container-dependencies: '{"web":["api"]}'
    spec:
      timeoutSeconds: 3600 # a match replay is one long request
      containers:
        - name: web
          image: REGION-docker.pkg.dev/PROJECT/REPO/web:v1
          ports: [{ containerPort: 3000 }]
          resources: { limits: { cpu: '1', memory: 1Gi } }
        - name: api
          image: REGION-docker.pkg.dev/PROJECT/REPO/api:v1
          env:
            - { name: TRUST_PROXY, value: 'true' }
            - { name: DOCS_ENABLED, value: 'false' }
            - { name: AI_ENABLED, value: 'false' }
            - { name: CORS_ORIGINS, value: 'https://YOUR-ADDRESS' }
          startupProbe: { httpGet: { path: /health, port: 3001 } }
          resources: { limits: { cpu: '1', memory: 2Gi } }
```

```sh
gcloud run services replace service.yaml --region REGION
gcloud run services add-iam-policy-binding scoutlens --region REGION \
  --member=allUsers --role=roles/run.invoker
```

If you use the free `run.app` address, you only learn it after the first deploy. Build the web image again with it as `SITE_URL`.

To keep it awake, have a free uptime monitor or Cloud Scheduler open the home page every few minutes. Before you share the link, check that two people get separate rate limits.

## The AI chat

**Google's terms allow only the paid tier for apps offered to people in the EU, UK and Switzerland.** Text sent on free keys may also be used to improve Google's products, and people may read it. So free keys are fine for local use, but not behind a public link. ([Terms](https://aistudio.google.com/docs/terms), read 23 December 2026.)

| Choice | Settings | What it means |
|---|---|---|
| **A paid key with a cap** | `AI_ENABLED=true`, `LLM_GEMINI_PAID=true`, `LLM_DAILY_BUDGET_USD=0.50`, all three `LLM_*_MODELS` lists on priced Gemini models, and only the paid project's key | At most about $15 a month. Also set a $10 monthly cap at Google |
| **AI off** | `AI_ENABLED=false` | Costs nothing. Charts, written summaries and rule-based search still work |
| Free keys | `AI_ENABLED=true` | Breaks the term above for visitors from those countries |

The dollar limit is checked before each call, so the last call of the day can go slightly over. The API refuses to start if `LLM_GEMINI_PAID=true` has no dollar limit, or if it does not know the model's price.

Before AI goes live, the 20-question live test must show no invented numbers:

```sh
pnpm --filter evals eval --live --only h2h --rpm 10
```

### Limits

| Limit | Value | Setting |
|---|---|---|
| Requests per visitor | 120 a minute | `RATE_LIMIT_DEFAULT_PER_MIN` |
| Requests from our own web server | 3,000 a minute | `RATE_LIMIT_SSR_PER_MIN` |
| AI questions per visitor | 30 in 24 hours, over chat, Investigate, Ask why and describe a player | `AI_QUESTIONS_PER_DAY_PER_IP` |
| Chat | 6 a minute per visitor | Fixed |
| Model requests | Counted per key and model, from the table in [`limits.ts`](../apps/api/src/ai/limits.ts). A billed key stops at 80% | `LLM_MODEL_LIMITS` |

Visitor limits are kept in memory, so a restart clears them. The AI's daily count and spending are kept in the `ledger` volume.

When a limit is reached, the visitor reads which one it was and when to come back.

## Switching things off

Change `deploy/.env`, then run `docker compose -f deploy/compose.yml up -d --wait`.

| Setting | What happens | Use it for |
|---|---|---|
| `PUBLIC_DEMO=false` | **Everything goes.** The API answers 451 with no data, pages show "This demo is offline", and link previews show the plain logo image | A takedown request |
| `REPLAY_ENABLED=false` | Only the match replay and match moments stop. Shot and pass maps still show single events | A problem with the replay only |
| `AI_ENABLED=false` | No AI calls. The rest works | AI cost or bad answers |

Taking the site offline took 11 seconds in testing. On Cloud Run, change the value in `service.yaml` and run `replace` again.

`PUBLIC_DEMO=false` stops the site from serving data. It does not delete anything. After a takedown request, also delete the database from the server, or the image from the registry. Copies in other people's browsers, search engines or chat apps are out of reach.

## After deploying

- `https://YOUR-ADDRESS/api/health` answers `ok` with a `data_version`.
- Home lists players, and the case study shows its results.
- The StatsBomb logo is on every page.
- A replay moves smoothly, not in bursts.
- A player's link pasted into a chat shows its preview image.
- `https://YOUR-ADDRESS/api/docs` answers 404, and `http://SERVER:3001` does not answer.
- `PUBLIC_DEMO=false` takes the site offline. Then turn it back on.
- A free uptime monitor checks `/api/health` every 5 minutes and emails you.

## Trying it locally

Put this in `deploy/.env`. The ports then open to the local machine only:

```sh
SITE_URL=http://localhost
AI_ENABLED=false
DATA_SCOPE=fixture
SCOUTLENS_DATA_DIR=../data
HTTP_PORT=127.0.0.1:80
HTTPS_PORT=127.0.0.1:443
```

Build the made-up data with `pnpm data:build --scope=fixture`, start the stack as in step 4, and open http://localhost. Use `DATA_SCOPE=pl1516` for the real database. Stop it with `docker compose -f deploy/compose.yml down`.

A plain `pnpm build` does not pass `API_URL` to the web build, so use the Docker build for anything you deploy.
