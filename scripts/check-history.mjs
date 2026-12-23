/**
 * Is this branch safe to push? Reads every file version reachable from a ref and compares it with
 * the real database on this machine (docs/DATA_LICENCES.md). Read-only; prints no secret values.
 *
 *   node scripts/check-history.mjs [ref]      (default HEAD)
 *
 * Fails on: a real StatsBomb event id, a database/raw/env file, or something shaped like a key.
 * Files naming several real players are listed for a person to judge, because prose may name them
 * and a table of their figures may not.
 */
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const REF = process.argv[2] ?? 'HEAD';
const LIST_FROM = 5;

const FORBIDDEN_FILE =
  /(\.(duckdb|wal|parquet|pem|key)$)|(^|\/)\.env(\.(?!example$)[^/]*)?$|^data\/(raw|build|review|frozen)\/|^(reports|research_notes)\//;
const SECRET =
  /AIza[\w-]{35}|gsk_[A-Za-z0-9]{40,}|sk-[A-Za-z0-9_-]{32,}|gh[pousr]_[A-Za-z0-9]{36}|github_pat_\w{50,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----/;
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
const BINARY = /pnpm-lock\.yaml$|\.(ttf|woff2|onnx|png)$/;

async function realData() {
  const require = createRequire(resolve(ROOT, 'data/pipeline/package.json'));
  const { DuckDBInstance } = await import(pathToFileURL(require.resolve('@duckdb/node-api')).href);
  const file = resolve(ROOT, 'data/build/scoutlens.duckdb');
  const db = await (await DuckDBInstance.create(file, { access_mode: 'READ_ONLY' })).connect();
  const values = async (sql) => (await db.runAndReadAll(sql)).getRowsJS().map(([v]) => String(v));
  const columns = (
    await db.runAndReadAll(
      `SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'main'`,
    )
  ).getRowsJS();
  const ids = new Set();
  const names = new Set();
  for (const [table, column] of columns) {
    const all = `SELECT DISTINCT "${column}" FROM "${table}" WHERE "${column}" IS NOT NULL`;
    if (column === 'event_id') for (const id of await values(all)) ids.add(id);
    if (/player/.test(table) && /player_name|nickname|^name$|short_name|full_name/.test(column))
      for (const name of await values(all)) if (name.includes(' ')) names.add(name);
  }
  if (ids.size === 0 || names.size === 0) throw new Error(`${file} holds no real data to compare`);
  return { ids, names: [...names] };
}

function* blobs() {
  const git = (args, input) =>
    execFileSync('git', args, { cwd: ROOT, input, maxBuffer: 2 ** 31 - 1 });
  const paths = new Map(
    git(['rev-list', '--objects', REF])
      .toString()
      .split('\n')
      .filter((line) => line.length > 41)
      .map((line) => [line.slice(0, 40), line.slice(41)]),
  );
  const out = git(['cat-file', '--batch'], [...paths.keys()].join('\n') + '\n');
  for (let at = 0; at < out.length;) {
    const eol = out.indexOf(10, at);
    const [sha, type, size] = out.subarray(at, eol).toString().split(' ');
    const end = eol + 1 + Number(size);
    if (type === 'blob') yield { path: paths.get(sha), text: out.toString('utf8', eol + 1, end) };
    at = end + 1;
  }
}

const { ids, names } = await realData();
const problems = new Set();
const named = new Map();
let count = 0;
for (const { path, text } of blobs()) {
  count++;
  if (FORBIDDEN_FILE.test(path)) problems.add(`file that must stay private: ${path}`);
  if (SECRET.test(text)) problems.add(`something shaped like a key: ${path}`);
  for (const [id] of text.matchAll(UUID))
    if (ids.has(id)) problems.add(`real StatsBomb event id: ${path}`);
  if (BINARY.test(path)) continue;
  const found = names.filter((name) => text.includes(name)).length;
  if (found >= LIST_FROM) named.set(path, Math.max(found, named.get(path) ?? 0));
}
console.log(
  `${count} file versions in ${REF}, against ${ids.size} event ids and ${names.length} names`,
);
for (const [path, n] of [...named].sort((a, b) => b[1] - a[1]))
  console.log(`  check by eye: ${path} names ${n} real players in some version`);
for (const problem of problems) console.error(`  FAIL ${problem}`);
console.log(
  problems.size === 0
    ? 'No problem found. Judge any file listed above before you push.'
    : 'Do not push.',
);
process.exit(problems.size === 0 ? 0 : 1);
