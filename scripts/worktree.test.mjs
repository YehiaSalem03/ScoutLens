import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

// The suite itself may run under heavy.mjs or a git hook.
const ENV = Object.fromEntries(
  Object.entries(process.env).filter(
    ([key]) => key !== 'SCOUTLENS_HEAVY_TURN' && !key.startsWith('GIT_'),
  ),
);
const PATH = Object.keys(ENV).find((key) => key.toUpperCase() === 'PATH') ?? 'PATH';

/** Stands in for pnpm: records the call and makes something to "install". */
const PNPM = `const fs = require('fs');
const path = require('path');
fs.appendFileSync(path.join(__dirname, 'calls'), process.cwd() + '|' + process.argv.slice(2).join(' ') + '\\n');
fs.mkdirSync('node_modules/dep', { recursive: true });
fs.writeFileSync('node_modules/dep/index.js', '');
if (process.env.STUB_EXTRA) {
  fs.mkdirSync('data/build', { recursive: true });
  fs.writeFileSync('data/build/stray', 'x');
}
process.exit(process.env.STUB_FAIL ? 1 : 0);`;

function git(cwd, ...args) {
  const result = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], {
    cwd,
    env: ENV,
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

function put(folder, path, content = path) {
  mkdirSync(dirname(join(folder, path)), { recursive: true });
  writeFileSync(join(folder, path), content);
}

const read = (folder, path) => readFileSync(join(folder, path), 'utf8');

const link = (target, path) => {
  mkdirSync(dirname(path), { recursive: true });
  symlinkSync(target, path, 'junction');
};

/** A main folder with data, and a pnpm of its own on PATH. */
function fixture(t, { data = true } = {}) {
  const base = realpathSync.native(mkdtempSync(join(tmpdir(), 'worktree-')));
  const repo = join(base, 'repo');
  for (const file of ['worktree.mjs', 'lib/repo.mjs', 'lib/turns.mjs']) {
    mkdirSync(dirname(join(repo, 'scripts', file)), { recursive: true });
    copyFileSync(join(ROOT, 'scripts', file), join(repo, 'scripts', file));
  }
  copyFileSync(join(ROOT, '.gitignore'), join(repo, '.gitignore'));
  put(repo, 'apps/api/package.json', '{}');
  put(repo, 'data/ml/pyproject.toml');
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'add', '.');
  git(repo, 'commit', '-qm', 'start');

  put(repo, 'apps/api/.env', 'KEY=secret');
  if (data) {
    put(repo, 'data/raw/events/1.json');
    put(repo, 'data/raw/.env', 'KEY=secret');
    mkdirSync(join(repo, 'data/raw/empty'));
    put(repo, 'data/build/app.duckdb', 'database');
    put(repo, 'data/review/ages.csv', 'ages');
  }

  const bin = join(base, 'bin');
  put(bin, 'pnpm.cjs', PNPM);
  put(bin, 'pnpm.cmd', '@node "%~dp0pnpm.cjs" %*\r\n');
  put(bin, 'pnpm', '#!/bin/sh\nexec node "$(dirname "$0")/pnpm.cjs" "$@"\n');
  chmodSync(join(bin, 'pnpm'), 0o755);

  const run = (args, { cwd = repo, env = {} } = {}) =>
    new Promise((done) => {
      execFile(
        process.execPath,
        [join(repo, 'scripts', 'worktree.mjs'), ...args],
        { cwd, env: { ...ENV, [PATH]: `${bin}${delimiter}${ENV[PATH]}`, ...env } },
        (error, stdout, stderr) => done({ code: error?.code ?? 0, stdout, stderr }),
      );
    });

  t.after(() => rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));

  return { base, repo, bin, run, folder: (name) => join(`${repo}-wt`, name) };
}

async function added(f, name, ...flags) {
  const result = await f.run(['add', name, ...flags]);
  assert.equal(result.code, 0, result.stderr);
  return f.folder(name);
}

describe('worktree.mjs', { concurrency: true, timeout: 28_000 }, () => {
  test('add --no-data makes a branch from main and installs', async (t) => {
    const f = fixture(t);
    const result = await f.run(['add', 'docs', '--no-data', '--branch', 'case-study/docs']);
    assert.equal(result.code, 0, result.stderr);

    const folder = f.folder('docs');
    assert.equal(git(folder, 'branch', '--show-current'), 'case-study/docs');
    assert.equal(git(folder, 'rev-parse', 'HEAD'), git(f.repo, 'rev-parse', 'main'));
    assert.equal(read(f.bin, 'calls').trim(), `${folder}|install --frozen-lockfile`);
    assert.ok(!existsSync(join(folder, 'data/raw')));
    assert.ok(!existsSync(join(folder, 'apps/api/.env')));
    assert.match(result.stdout, /apps\/api\/\.env was not copied because it holds keys/);
    assert.match(result.stdout, /\.venv/);
  });

  test('add copies the data as real files and leaves every .env behind', async (t) => {
    const f = fixture(t);
    const elsewhere = join(f.base, 'elsewhere');
    put(elsewhere, 'linked.json', 'linked');
    link(elsewhere, join(f.repo, 'data/raw/linked'));

    const folder = await added(f, 'one');
    for (const path of [
      'data/raw/events/1.json',
      'data/build/app.duckdb',
      'data/review/ages.csv',
    ]) {
      assert.equal(read(folder, path), read(f.repo, path));
    }
    assert.equal(read(folder, 'data/raw/linked/linked.json'), 'linked');
    assert.ok(!lstatSync(join(folder, 'data/raw/linked')).isSymbolicLink());
    assert.ok(existsSync(join(folder, 'data/raw/empty')));
    assert.ok(!existsSync(join(folder, 'data/raw/.env')));
    assert.ok(!existsSync(join(folder, 'apps/api/.env')));

    put(folder, 'data/build/app.duckdb', 'changed');
    assert.equal(read(f.repo, 'data/build/app.duckdb'), 'database');
  });

  test('add warns about a missing data folder', async (t) => {
    const f = fixture(t, { data: false });
    const result = await f.run(['add', 'bare']);
    assert.equal(result.code, 0, result.stderr);
    assert.match(result.stdout, /warning: data\/review is missing/);
  });

  test('add fails loudly when the copy does not match', async (t) => {
    const f = fixture(t);
    const result = await f.run(['add', 'short'], { env: { STUB_EXTRA: '1' } });
    assert.equal(result.code, 1);
    assert.match(result.stderr, /the copy of data\/build does not match/);
    assert.match(result.stderr, /Nothing was deleted/);
    assert.ok(existsSync(f.folder('short')));
  });

  test('add says what is left when the install fails', async (t) => {
    const f = fixture(t);
    const result = await f.run(['add', 'broken'], { env: { STUB_FAIL: '1' } });
    assert.equal(result.code, 1);
    assert.match(result.stderr, /pnpm install failed/);
    assert.match(result.stderr, /worktree\.mjs remove broken, then git branch -d broken/);
    assert.ok(!existsSync(join(f.folder('broken'), 'data/raw')));
  });

  test('add refuses a bad name or one already taken', async (t) => {
    const f = fixture(t);
    git(f.repo, 'branch', 'taken');
    mkdirSync(f.folder('there'), { recursive: true });
    const refusals = [
      [['add', 'Bad Name'], /not a valid name/],
      [['add', '../up'], /not a valid name/],
      [['add', 'there'], /already exists/],
      [['add', 'taken'], /branch taken already exists/],
    ];
    for (const [args, message] of refusals) {
      const result = await f.run(args);
      assert.equal(result.code, 1);
      assert.match(result.stderr, message);
    }
    for (const args of [[], ['add'], ['remove', 'x', '--force']]) {
      assert.equal((await f.run(args)).code, 2);
    }
  });

  test('remove deletes a finished worktree and keeps its branch', async (t) => {
    const f = fixture(t);
    const folder = await added(f, 'done');
    put(folder, 'apps/api/dist/main.js');
    put(folder, '.turbo/log');
    put(folder, 'data/ml/ml/__pycache__/a.pyc');
    put(folder, 'apps/web/tsconfig.tsbuildinfo');
    put(folder, 'data/frozen/frozen.json', '{}');
    link(join(folder, 'node_modules/dep'), join(folder, 'apps/api/node_modules/dep'));

    const result = await f.run(['remove', 'done']);
    assert.equal(result.code, 0, result.stderr);
    assert.ok(!existsSync(folder));
    assert.match(result.stdout, /git branch -d done/);
    assert.equal(git(f.repo, 'branch', '--list', 'done').trim(), 'done');
    assert.doesNotMatch(git(f.repo, 'worktree', 'list'), /done/);
    assert.equal(read(f.repo, 'data/review/ages.csv'), 'ages');
  });

  test('remove gives every reason to keep a worktree at once', async (t) => {
    const f = fixture(t);
    const folder = await added(f, 'busy');
    put(folder, 'apps/api/package.json', '{ "changed": true }');
    git(folder, 'commit', '-qam', 'unmerged work');
    put(folder, 'data/ml/pyproject.toml', 'edited');
    put(folder, 'notes.txt');
    put(folder, 'apps/api/.env', 'KEY=other');
    put(folder, 'data/llm_logs/spend.jsonl');
    put(folder, '.plan/STATUS.md');
    put(folder, 'data/review/ages.csv', 'corrected ages');
    put(folder, 'data/review/new.csv');
    git(f.repo, 'worktree', 'lock', '--reason', 'kept', folder);
    const queue = await import(pathToFileURL(join(f.repo, 'scripts/lib/turns.mjs')).href);
    const turn = await queue.takeTurn({
      dbPath: join(f.repo, '.git/scoutlens-heavy.sqlite'),
      command: 'pnpm test',
      folder: join(folder, 'apps'),
    });

    const result = await f.run(['remove', 'busy'], { cwd: join(folder, 'apps') });
    // Before the cleanup, which cannot delete an open database.
    turn.release();
    assert.equal(result.code, 1);
    for (const reason of [
      /you are inside it/,
      /uncommitted or untracked files/,
      /notes\.txt/,
      /data\/ml\/pyproject\.toml/,
      /commits that are not in main[\s\S]*unmerged work/,
      /locked \(kept\)/,
      /a turn running or waiting[\s\S]*pnpm test/,
      /cannot be rebuilt[\s\S]*apps\/api\/\.env/,
      /data\/llm_logs\//,
      /\.plan\//,
      /differ from the main folder's[\s\S]*data\/review\/ages\.csv/,
      /data\/review\/new\.csv/,
    ]) {
      assert.match(result.stderr, reason);
    }
    assert.ok(existsSync(join(folder, 'node_modules/dep/index.js')));
    assert.equal(read(folder, 'notes.txt'), 'notes.txt');
  });

  test('remove never follows a link out of the worktree', async (t) => {
    const f = fixture(t);
    const folder = await added(f, 'linked', '--no-data');
    const outside = join(f.base, 'outside');
    put(outside, 'precious.txt');
    link(outside, join(folder, 'node_modules/escape'));
    link(join(f.repo, 'data/raw'), join(folder, 'data/raw'));

    const result = await f.run(['remove', 'linked']);
    assert.equal(result.code, 1);
    assert.match(result.stderr, /links that could lead a delete elsewhere/);
    assert.match(result.stderr, /node_modules\/escape/);
    assert.match(result.stderr, /data\/raw -> /);
    assert.equal(read(outside, 'precious.txt'), 'precious.txt');
    assert.equal(read(f.repo, 'data/raw/events/1.json'), 'data/raw/events/1.json');
    assert.ok(existsSync(join(folder, 'node_modules/escape')));
  });

  test('remove only touches registered worktrees beside the main folder', async (t) => {
    const f = fixture(t);
    put(f.folder('stray'), 'keep.txt');
    for (const name of ['stray', 'missing']) {
      const result = await f.run(['remove', name]);
      assert.equal(result.code, 1);
      assert.match(result.stderr, /is not a worktree of this repository/);
    }
    assert.ok(existsSync(join(f.folder('stray'), 'keep.txt')));
  });
});
