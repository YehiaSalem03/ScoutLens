/**
 * Starts the built API and web app on the real data for a measurement, and always stops them.
 *   import { withServers } from './lib/serve.mjs';
 *   await withServers(async ({ web, api }) => { ... });
 *
 * Design position: a server already on either port is never reused, because it may be another
 * folder's build and the figures would then describe code nobody meant to measure. Ports 3200 and
 * 3201 are apart from the dev (3000/3001) and e2e (3100/3101) ones.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { connect } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const webDir = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const root = resolve(webDir, '..', '..');
const require = createRequire(join(webDir, 'package.json'));

const WEB_PORT = 3200;
const API_PORT = 3201;
const WEB = `http://localhost:${WEB_PORT}`;
const API = `http://localhost:${API_PORT}`;
const START_MS = 90_000;
const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK'];

const BUILD_API = 'node scripts/heavy.mjs -- pnpm --filter @scoutlens/api build';
const BUILD_WEB = `API_URL=${API} node scripts/heavy.mjs -- pnpm -C apps/web build`;

function assertBuilt() {
  if (!existsSync(join(root, 'apps/api/dist/main.js')))
    throw new Error(`The API is not built. Run: ${BUILD_API}`);
  if (!existsSync(join(webDir, '.next/BUILD_ID')))
    throw new Error(`The web app is not built. Run: ${BUILD_WEB}`);
  // Rewrites are baked in at build time, so a build for another API would send /api/* elsewhere.
  const manifest = readFileSync(join(webDir, '.next/routes-manifest.json'), 'utf8');
  if (!manifest.includes(`${API}/`))
    throw new Error(`The web build rewrites /api to another server. Rebuild: ${BUILD_WEB}`);
}

function answers(port, host) {
  return new Promise((done) => {
    const socket = connect({ port, host });
    const settle = (result) => {
      socket.destroy();
      done(result);
    };
    socket.setTimeout(1_000, () => settle(false));
    socket.once('connect', () => settle(true));
    socket.once('error', () => settle(false));
  });
}

async function assertPortFree(port) {
  const found = await Promise.all([answers(port, '127.0.0.1'), answers(port, '::1')]);
  if (found.includes(true))
    throw new Error(
      `Port ${port} is already in use. That server may be another folder's code, so it is not ` +
        'reused: stop it, or wait for its run to finish.',
    );
}

/** A server process, with the tail of its output kept for the message when it fails. */
function start(args, cwd, env) {
  const child = spawn(process.execPath, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
  const server = { child, tail: '' };
  const keep = (chunk) => {
    server.tail = (server.tail + chunk).slice(-2_000);
  };
  child.stdout.on('data', keep);
  child.stderr.on('data', keep);
  child.on('error', (error) => keep(error.message));
  return server;
}

const exited = ({ child }) => child.exitCode !== null || child.signalCode !== null;

function kill({ child }) {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
  if (process.platform === 'win32')
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else child.kill('SIGKILL');
}

async function stop(server) {
  if (!server.child.pid || exited(server)) return;
  const gone = new Promise((done) => server.child.once('exit', done));
  kill(server);
  await gone;
}

async function up(url, server, name) {
  const until = Date.now() + START_MS;
  while (Date.now() < until) {
    if (exited(server)) throw new Error(`The ${name} stopped while starting:\n${server.tail}`);
    try {
      if ((await fetch(url, { signal: AbortSignal.timeout(10_000) })).ok) return;
    } catch {
      // Not listening yet.
    }
    await new Promise((done) => setTimeout(done, 250));
  }
  throw new Error(`The ${name} did not answer ${url}:\n${server.tail}`);
}

export async function withServers(fn) {
  assertBuilt();
  await assertPortFree(API_PORT);
  await assertPortFree(WEB_PORT);

  const servers = [];
  const killAll = () => servers.forEach(kill);
  const interrupted = () => {
    killAll();
    process.exit(130);
  };
  process.on('exit', killAll);
  for (const signal of SIGNALS) process.on(signal, interrupted);

  try {
    const env = { ...process.env, NODE_ENV: 'production' };
    const api = start(['apps/api/dist/main.js'], root, {
      ...env,
      DATA_SCOPE: 'pl1516',
      DATA_DIR: join(root, 'data'),
      PORT: String(API_PORT),
      AI_ENABLED: '0',
      DOCS_ENABLED: 'false',
      LOG_LEVEL: 'warn',
      // A measurement asks for far more than one visitor would; this is not a throttling test.
      RATE_LIMIT_DEFAULT_PER_MIN: '100000',
    });
    servers.push(api);
    await up(`${API}/health`, api, 'API');
    const next = require.resolve('next/dist/bin/next');
    const web = start([next, 'start', '-p', String(WEB_PORT)], webDir, { ...env, API_URL: API });
    servers.push(web);
    await up(`${WEB}/`, web, 'web server');
    return await fn({ web: WEB, api: API });
  } finally {
    await Promise.all(servers.map(stop));
    process.off('exit', killAll);
    for (const signal of SIGNALS) process.off(signal, interrupted);
  }
}
