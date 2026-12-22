#!/usr/bin/env node
/**
 * Runs a command only when no other heavy command is running, in any worktree of
 * this repository. It waits its turn, says who holds it, and passes the exit
 * code through.
 *   node scripts/heavy.mjs -- pnpm test
 *   node scripts/heavy.mjs --status
 *
 * Design position: the queue lives in the shared git folder (lib/turns.mjs), so
 * every folder sees the same one and nothing needs to be running to serve it.
 * The failure it prevents is two test runs, builds or data rebuilds in
 * different folders fighting over ports, memory and CPU, and failing for
 * reasons that have nothing to do with the code.
 */
import { spawn } from 'node:child_process';
import { constants } from 'node:os';
import { spawnSpec } from './lib/repo.mjs';
import {
  TURN_ENV,
  Interrupted,
  duration,
  inheritedTurn,
  killTree,
  listTurns,
  pidAlive,
  queuePath,
  say,
  takeTurn,
} from './lib/turns.mjs';

const USAGE = `Usage:
  node scripts/heavy.mjs -- <command> [args]   run the command when it is your turn
  node scripts/heavy.mjs --status              show who is running and who is waiting
`;

const GRACE_MS = 10_000;

function status() {
  const rows = listTurns();
  if (rows.length === 0) {
    console.log('heavy: the queue is free.');
    return;
  }
  for (const row of rows) {
    const state = row.started_at ? 'running' : 'waiting';
    const since = duration(Date.now() - (row.started_at ?? row.queued_at));
    const gone = pidAlive(row.pid)
      ? ''
      : ' (its process is gone; the next one in line will check what it left)';
    console.log(`${state} ${since}  pid ${row.pid}  ${row.folder}  ${row.command}${gone}`);
  }
}

function label(argv) {
  const text = argv.map((part) => (/\s/.test(part) ? JSON.stringify(part) : part)).join(' ');
  return text.length > 120 ? `${text.slice(0, 117)}...` : text;
}

function cannotStart(command, error) {
  if (!error || error.code === 'ENOENT') {
    say(`command not found: ${command}. Check the spelling and that it is on PATH.`);
    return 127;
  }
  say(`could not start ${command}: ${error.message}`);
  return 126;
}

async function run([command, ...args]) {
  let spec;
  try {
    spec = spawnSpec(command, args);
  } catch (error) {
    return cannotStart(command, error);
  }
  if (!spec) return cannotStart(command);

  const dbPath = queuePath();
  const nested = inheritedTurn(dbPath);
  const name = label([command, ...args]);

  const stop = new AbortController();
  let child = null;
  let presses = 0;
  let force = null;
  const interrupt = (signal) => {
    presses += 1;
    stop.abort();
    if (!child) return;
    // Ctrl+C already reaches the child through the terminal; the others do not.
    if (process.platform !== 'win32' && signal !== 'SIGINT') child.kill(signal);
    if (presses === 1) {
      say(`interrupted; giving the command ${GRACE_MS / 1000}s to stop. Again to stop it now.`);
      force = setTimeout(() => killTree(child.pid), GRACE_MS);
    } else {
      killTree(child.pid);
    }
  };
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) {
    process.on(signal, () => interrupt(signal));
  }

  let turn = null;
  let started = 0;
  if (!nested) {
    try {
      turn = await takeTurn({ dbPath, command: name, signal: stop.signal });
    } catch (error) {
      if (!(error instanceof Interrupted)) throw error;
      say('interrupted while waiting; left the queue.');
      return 130;
    }
    started = Date.now();
    say(`your turn, running: ${name}`);
  }

  try {
    if (stop.signal.aborted) return 130;
    const code = await new Promise((done) => {
      let proc;
      try {
        proc = spawn(spec.file, spec.args, {
          ...spec.options,
          stdio: 'inherit',
          env: { ...process.env, [TURN_ENV]: String(turn?.id ?? nested) },
        });
      } catch (error) {
        done(cannotStart(command, error));
        return;
      }
      proc.on('error', (error) => {
        // With a pid it did start, so only its exit may end the turn.
        if (!proc.pid) done(cannotStart(command, error));
      });
      proc.on('exit', (status, signal) => done(signal ? 128 + constants.signals[signal] : status));
      if (proc.pid) {
        child = proc;
        turn?.setChild(proc.pid);
      }
    });
    return presses > 0 ? 130 : code;
  } finally {
    clearTimeout(force);
    if (turn) {
      turn.release();
      say(`done, turn released after ${duration(Date.now() - started)}.`);
    }
  }
}

const [first, ...rest] = process.argv.slice(2);
if (first === '--status' && rest.length === 0) {
  status();
} else if (first === '--' && rest.length > 0) {
  process.exitCode = await run(rest);
} else {
  process.stderr.write(USAGE);
  process.exitCode = 2;
}
