import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import {
  appendFileSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { describe, test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { descendants, pidAlive, staleDetector } from './lib/turns.mjs';

const SCRIPTS = fileURLToPath(new URL('.', import.meta.url));
const windows = process.platform === 'win32';

// The suite itself may run under heavy.mjs or a git hook.
const ENV = Object.fromEntries(
  Object.entries(process.env).filter(
    ([key]) => key !== 'SCOUTLENS_HEAVY_TURN' && !key.startsWith('GIT_'),
  ),
);

/** Commands for the queue to run. Every waiting one gives up by itself. */
const HELPERS = {
  'record.cjs': `const fs = require('fs');
const [log, name] = process.argv.slice(2);
fs.appendFileSync(log, 'start ' + name + '\\n');
setTimeout(() => fs.appendFileSync(log, 'end ' + name + '\\n'), 200);`,
  'hold.cjs': `const fs = require('fs');
const [log, name, stop] = process.argv.slice(2);
fs.appendFileSync(log, 'start ' + name + '\\n');
const limit = Date.now() + 25000;
setInterval(() => {
  if (!fs.existsSync(stop) && Date.now() < limit) return;
  fs.appendFileSync(log, 'end ' + name + '\\n');
  process.exit(0);
}, 50);`,
  'spawner.cjs': `const { spawn } = require('child_process');
const [log, stop] = process.argv.slice(2);
const hold = require('path').join(__dirname, 'hold.cjs');
spawn(process.execPath, [hold, log, 'orphan', stop], {
  detached: true, stdio: 'ignore', windowsHide: true,
}).unref();
const limit = Date.now() + 25000;
setInterval(() => {
  if (require('fs').existsSync(stop) || Date.now() > limit) process.exit(0);
}, 50);`,
  'print.cjs': `process.stdout.write(JSON.stringify(process.argv.slice(2)));`,
  // Stands in for Ctrl+C, which Windows cannot send to one process.
  'press.cjs': `const fs = require('fs');
let pressed = 0;
setInterval(() => {
  if (!process.argv[1].endsWith('heavy.mjs') || !fs.existsSync(process.env.PRESS)) return;
  for (; pressed < fs.statSync(process.env.PRESS).size; pressed += 1) process.emit('SIGINT');
}, 50).unref();`,
};

function git(cwd, ...args) {
  const result = spawnSync('git', args, { cwd, env: ENV, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
}

async function until(check, what, ms = 15_000) {
  const limit = Date.now() + ms;
  while (!check()) {
    assert.ok(Date.now() < limit, `timed out waiting for ${what}`);
    await sleep(50);
  }
}

/** A repository of its own, so the real queue is never touched. */
function fixture(t) {
  const base = realpathSync.native(mkdtempSync(join(tmpdir(), 'heavy-')));
  const repo = join(base, 'repo');
  mkdirSync(join(repo, 'scripts', 'lib'), { recursive: true });
  for (const file of ['heavy.mjs', 'lib/repo.mjs', 'lib/turns.mjs']) {
    copyFileSync(join(SCRIPTS, file), join(repo, 'scripts', file));
  }
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'add', '.');
  git(repo, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'scripts');
  for (const [name, source] of Object.entries(HELPERS)) writeFileSync(join(base, name), source);

  const log = join(base, 'log');
  const stop = join(base, 'stop');
  writeFileSync(log, '');
  const processes = [];

  function start(args, { folder = repo, env = {}, press } = {}) {
    const preload = press ? ['--require', join(base, 'press.cjs')] : [];
    const child = spawn(
      process.execPath,
      [...preload, join(folder, 'scripts', 'heavy.mjs'), ...args],
      { cwd: folder, env: { ...ENV, ...env, ...(press && { PRESS: press }) } },
    );
    const output = { stdout: '', stderr: '' };
    child.stdout.on('data', (data) => (output.stdout += data));
    child.stderr.on('data', (data) => (output.stderr += data));
    const done = new Promise((finish) => child.on('close', (code) => finish({ code, ...output })));
    processes.push(child);
    return { child, done, output };
  }

  function rows() {
    const file = join(repo, '.git', 'scoutlens-heavy.sqlite');
    if (!existsSync(file)) return [];
    const db = new DatabaseSync(file);
    try {
      db.exec('PRAGMA busy_timeout=5000');
      return db.prepare('SELECT * FROM turns ORDER BY id').all();
    } catch (error) {
      if (/no such table/.test(error.message)) return [];
      throw error;
    } finally {
      db.close();
    }
  }

  const node = (helper, ...args) => ['--', process.execPath, join(base, helper), ...args];
  const lines = () => readFileSync(log, 'utf8').split('\n').filter(Boolean);
  const logged = (line) => () => lines().includes(line);

  t.after(async () => {
    writeFileSync(stop, '');
    for (const child of processes) child.kill('SIGKILL');
    await sleep(300);
    rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  });

  return { base, repo, log, stop, start, rows, node, lines, logged };
}

describe('heavy.mjs', { concurrency: true, timeout: 28_000 }, () => {
  test('two folders asking together never overlap', async (t) => {
    const f = fixture(t);
    const other = join(f.base, 'other');
    git(f.repo, 'worktree', 'add', '-q', '-b', 'other', other);

    const runs = [1, 2, 3, 4, 5, 6].map((n) =>
      f.start(f.node('record.cjs', f.log, `${n}`), { folder: n % 2 ? f.repo : other }),
    );
    for (const result of await Promise.all(runs.map((run) => run.done))) {
      assert.equal(result.code, 0, result.stderr);
    }

    const lines = f.lines();
    assert.equal(lines.length, 12);
    for (let i = 0; i < 12; i += 2) {
      assert.equal(lines[i + 1], lines[i].replace('start', 'end'), lines.join(', '));
    }
  });

  test('serves turns in the order asked and says who holds it', async (t) => {
    const f = fixture(t);
    const holder = f.start(f.node('hold.cjs', f.log, 'holder', f.stop));
    await until(f.logged('start holder'), 'the holder');
    const waiters = [];
    for (const name of ['a', 'b', 'c']) {
      waiters.push(f.start(f.node('record.cjs', f.log, name)));
      await until(() => f.rows().length === waiters.length + 1, `${name} to queue`);
    }
    await until(() => /2 ahead/.test(waiters[1].output.stderr), 'the notice');
    assert.match(waiters[1].output.stderr, /Running now: .*hold\.cjs.*pid \d+/);

    const status = await f.start(['--status']).done;
    assert.match(status.stdout, /running .*hold\.cjs/);
    assert.equal(status.stdout.match(/^waiting /gm).length, 3);

    writeFileSync(f.stop, '');
    await Promise.all([holder, ...waiters].map((run) => run.done));
    assert.deepEqual(
      f.lines().filter((line) => line.startsWith('start')),
      ['start holder', 'start a', 'start b', 'start c'],
    );
  });

  test('passes the exit code through and frees the turn', async (t) => {
    const f = fixture(t);
    const exit = (code) => ['--', process.execPath, '-e', `process.exit(${code})`];
    assert.equal((await f.start(exit(7)).done).code, 7);
    if (windows) assert.equal((await f.start(exit(3221226505)).done).code, 3221226505);

    const missing = await f.start(['--', 'no-such-command']).done;
    assert.equal(missing.code, 127);
    assert.match(missing.stderr, /command not found: no-such-command/);

    assert.match((await f.start(['--status']).done).stdout, /queue is free/);
    for (const args of [[], ['--'], ['pnpm', 'test']]) {
      const wrong = await f.start(args).done;
      assert.equal(wrong.code, 2);
      assert.match(wrong.stderr, /Usage/);
    }
  });

  test('passes odd arguments intact, also through a .cmd shim', async (t) => {
    const f = fixture(t);
    const odd = ['a b', 'say "hi"', 'x&y', '100%', '%PATH%', 'a^b', 'C:\\dir\\', '', '(p)'];
    odd.push('a|b<c>d', '!x!', '"q" & echo no', 'e2e:x');

    const direct = await f.start(f.node('print.cjs', ...odd)).done;
    assert.equal(direct.code, 0, direct.stderr);
    assert.deepEqual(JSON.parse(direct.stdout), odd);
    if (!windows) return;

    // The shape of the pnpm shim: %* inside a parenthesised block.
    const bin = join(f.base, 'my bin');
    mkdirSync(bin);
    writeFileSync(
      join(bin, 'shim.cmd'),
      `@SETLOCAL\r\n@IF 1==1 (\r\n  "${process.execPath}" "%~dp0\\..\\print.cjs" %*\r\n)\r\n`,
    );
    const path = Object.keys(ENV).find((key) => key.toUpperCase() === 'PATH');
    const env = { [path]: `${bin}${delimiter}${ENV[path]}` };
    const shim = await f.start(['--', 'shim', ...odd], { env }).done;
    assert.equal(shim.code, 0, shim.stderr);
    assert.deepEqual(JSON.parse(shim.stdout), odd);
  });

  test('a queue inside a turn runs at once', async (t) => {
    const f = fixture(t);
    const inner = 'console.log("inner", process.env.SCOUTLENS_HEAVY_TURN)';
    const heavy = join(f.repo, 'scripts', 'heavy.mjs');
    const result = await f.start([
      '--',
      process.execPath,
      heavy,
      '--',
      process.execPath,
      '-e',
      inner,
    ]).done;
    assert.equal(result.code, 0, result.stderr);
    assert.match(result.stdout, /inner 1/);
  });

  test('a waiter that dies does not hold up the queue', async (t) => {
    const f = fixture(t);
    const holder = f.start(f.node('hold.cjs', f.log, 'holder', f.stop));
    await until(f.logged('start holder'), 'the holder');
    const dead = f.start(f.node('record.cjs', f.log, 'dead'));
    await until(() => f.rows().length === 2, 'the first waiter');
    const next = f.start(f.node('record.cjs', f.log, 'next'));
    await until(() => f.rows().length === 3, 'the second waiter');

    dead.child.kill('SIGKILL');
    writeFileSync(f.stop, '');
    assert.equal((await holder.done).code, 0);
    assert.equal((await next.done).code, 0);
    assert.ok(!f.lines().includes('start dead'));
    assert.equal(f.rows().length, 0);
  });

  test('recovers from a holder that died with nothing left running', async (t) => {
    const f = fixture(t);
    const holder = f.start(f.node('hold.cjs', f.log, 'holder', f.stop));
    await until(f.logged('start holder'), 'the holder');
    await until(() => f.rows()[0]?.child_pid, 'the child pid');
    const [{ child_pid: command }] = f.rows();

    holder.child.kill('SIGKILL');
    if (pidAlive(command)) process.kill(command, 'SIGKILL');
    await until(() => !pidAlive(command), 'the command to stop');

    const next = await f.start(f.node('record.cjs', f.log, 'next')).done;
    assert.equal(next.code, 0, next.stderr);
    assert.match(next.stderr, /recovered a turn from a holder that died/);
    assert.ok(f.logged('end next')());
  });

  test('keeps the turn while the command of a dead holder runs', async (t) => {
    const f = fixture(t);
    const holder = f.start(f.node('spawner.cjs', f.log, f.stop));
    await until(f.logged('start orphan'), 'the orphan to be');
    await until(() => f.rows()[0]?.child_pid, 'the child pid');
    holder.child.kill('SIGKILL');

    const next = f.start(f.node('record.cjs', f.log, 'next'));
    await until(() => /still runs/.test(next.output.stderr), 'the leftover message');
    assert.match(next.output.stderr, windows ? /taskkill \/PID \d+ \/T \/F/ : /kill \d+/);
    await sleep(1500);
    assert.ok(!f.logged('start next')());

    writeFileSync(f.stop, '');
    assert.equal((await next.done).code, 0);
    assert.deepEqual(f.lines(), ['start orphan', 'end orphan', 'start next', 'end next']);
  });

  test('Ctrl+C while waiting leaves the queue', async (t) => {
    const f = fixture(t);
    f.start(f.node('hold.cjs', f.log, 'holder', f.stop));
    await until(f.logged('start holder'), 'the holder');
    const press = join(f.base, 'press');
    const waiter = f.start(f.node('record.cjs', f.log, 'waiter'), { press });
    await until(() => f.rows().length === 2, 'the waiter');

    appendFileSync(press, '.');
    const result = await waiter.done;
    assert.equal(result.code, 130, result.stderr);
    assert.equal(f.rows().length, 1);
  });

  test('Ctrl+C keeps the turn until the command has stopped', async (t) => {
    const f = fixture(t);
    const press = join(f.base, 'press');
    const run = f.start(f.node('hold.cjs', f.log, 'holder', f.stop), { press });
    await until(f.logged('start holder'), 'the command');

    appendFileSync(press, '.');
    await until(() => /interrupted/.test(run.output.stderr), 'the first press');
    await sleep(500);
    assert.equal(f.rows().length, 1);

    writeFileSync(f.stop, '');
    assert.equal((await run.done).code, 130);
    assert.ok(f.logged('end holder')());
    assert.equal(f.rows().length, 0);
  });

  test('a second Ctrl+C stops the command at once', async (t) => {
    const f = fixture(t);
    const press = join(f.base, 'press');
    const run = f.start(f.node('hold.cjs', f.log, 'holder', f.stop), { press });
    await until(f.logged('start holder'), 'the command');
    await until(() => f.rows()[0]?.child_pid, 'the child pid');
    const [{ child_pid: command }] = f.rows();

    appendFileSync(press, '..');
    assert.equal((await run.done).code, 130);
    assert.ok(!pidAlive(command));
    assert.ok(!f.logged('end holder')());
    assert.equal(f.rows().length, 0);
  });

  test('calls a beat stale only after enough looks, however far apart', () => {
    const stale = staleDetector({ samples: 3, gapMs: 1000 });
    const row = { id: 1, beat: 5 };
    assert.equal(stale(row, 0), false);
    assert.equal(stale(row, 10), false);
    // A laptop that slept for an hour has still only looked once more.
    assert.equal(stale(row, 3_600_000), false);
    assert.equal(stale(row, 3_601_000), false);
    assert.equal(stale(row, 3_602_000), true);
    assert.equal(stale({ id: 1, beat: 6 }, 3_603_000), false);
  });

  test('finds what a dead process left, and ignores the turbo daemon', () => {
    const entry = (pid, ppid, created, command = '') => ({ pid, ppid, created, command });
    const table = [
      entry(20, 10, 100),
      entry(30, 20, 110),
      entry(40, 11, 120),
      entry(50, 10, 5),
      entry(60, 10, 130, 'C:\\x\\turbo.exe --skip-infer daemon'),
      entry(70, 99, 140),
    ];
    const found = descendants(table, [10, 11], 50).map((process) => process.pid);
    assert.deepEqual(found.sort(), [20, 30, 40]);
  });
});
