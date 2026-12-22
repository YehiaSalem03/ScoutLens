import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { mainFolder } from './lib/repo.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const WINDOWS = process.platform === 'win32';
const VENV_PYTHON = WINDOWS ? ['Scripts', 'python.exe'] : ['bin', 'python'];
const ENV = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')),
);

/** Only used to build throwaway virtualenvs: the suite never runs this repo's ML code. */
const realPython = [ROOT, mainFolder()]
  .map((folder) => join(folder, 'data', 'ml', '.venv', ...VENV_PYTHON))
  .find((path) => existsSync(path));

function run(file, args, cwd) {
  return spawnSync(file, args, { cwd, env: ENV, encoding: 'utf8' });
}

function git(cwd, ...args) {
  const result = run('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], cwd);
  assert.equal(result.status, 0, result.stderr);
}

function put(folder, path, content) {
  mkdirSync(dirname(join(folder, path)), { recursive: true });
  writeFileSync(join(folder, path), content);
}

/** A main folder and a worktree of it, neither with a .venv yet. */
function fixture(t) {
  const base = realpathSync.native(mkdtempSync(join(tmpdir(), 'ml-')));
  t.after(() => rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
  const repo = join(base, 'repo');
  const tree = join(base, 'tree');
  for (const file of ['ml.mjs', 'lib/repo.mjs']) {
    mkdirSync(dirname(join(repo, 'scripts', file)), { recursive: true });
    copyFileSync(join(ROOT, 'scripts', file), join(repo, 'scripts', file));
  }
  put(repo, '.gitignore', '.venv/\n__pycache__/\n');
  put(
    repo,
    'data/ml/ml/__main__.py',
    'import sys\nprint(sys.prefix)\nprint(__file__)\nprint(sys.argv[1:])\n',
  );
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'add', '.');
  git(repo, 'commit', '-qm', 'start');
  git(repo, 'worktree', 'add', '-q', '-b', 'side', tree);
  const ml = (folder) => run(process.execPath, [join(folder, 'scripts', 'ml.mjs'), 'gate'], folder);
  return { repo, tree, ml };
}

/** An interpreter that cannot start, so the message shows which one was picked. */
function broken(folder) {
  const path = join(folder, 'data', 'ml', '.venv', ...VENV_PYTHON);
  put(folder, join('data', 'ml', '.venv', ...VENV_PYTHON), 'not a program');
  chmodSync(path, 0o644);
  return path;
}

describe('ml.mjs', { concurrency: true, timeout: 28_000 }, () => {
  test('falls back to the main folder and says when it cannot start', (t) => {
    const f = fixture(t);
    const stand = broken(f.repo);
    const result = f.ml(f.tree);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /using the main folder's/);
    assert.ok(result.stderr.includes(`could not start ${stand}`), result.stderr);
  });

  test("prefers this folder's own .venv", (t) => {
    const f = fixture(t);
    broken(f.repo);
    const own = broken(f.tree);
    const result = f.ml(f.tree);
    assert.equal(result.status, 1);
    assert.doesNotMatch(result.stderr, /main folder/);
    assert.ok(result.stderr.includes(`could not start ${own}`), result.stderr);
  });

  test(
    "runs the worktree's code with the main folder's interpreter",
    { skip: !realPython && 'no data/ml/.venv to build a stand-in from' },
    (t) => {
      const f = fixture(t);
      const venv = join(f.repo, 'data', 'ml', '.venv');
      const made = run(realPython, ['-m', 'venv', '--without-pip', venv], f.repo);
      assert.equal(made.status, 0, made.stderr);

      const result = f.ml(f.tree);
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stderr, /using the main folder's/);
      const [prefix, module, args] = result.stdout.trim().split(/\r?\n/);
      assert.equal(realpathSync.native(prefix), realpathSync.native(venv));
      assert.equal(
        realpathSync.native(module),
        realpathSync.native(join(f.tree, 'data', 'ml', 'ml', '__main__.py')),
      );
      assert.equal(args, "['gate']");
    },
  );
});
