/**
 * The queue behind heavy.mjs: one heavy command at a time across every worktree.
 *
 * Design position: a row per process in a SQLite file in the shared git folder,
 * and the lowest row holds the turn. SQLite supplies the atomic step a lock
 * file lacks, ids are never reused so deleting a dead row is always safe, and
 * the queue is served in the order it was joined. A turn is only taken back
 * when its owner and everything it started are gone: the failure this prevents
 * is a second test run starting beside one that outlived its wrapper.
 */
import { execFile, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { commonGitDir } from './repo.mjs';

/** Set for the command holding a turn, so a queue inside it does not wait for itself. */
export const TURN_ENV = 'SCOUTLENS_HEAVY_TURN';

export const queuePath = () => join(commonGitDir(), 'scoutlens-heavy.sqlite');

const POLL_MS = 500;
const BEAT_MS = 2000;
const NOTICE_MS = 30_000;
const SNAPSHOT_MS = 5000;

export class Interrupted extends Error {
  constructor() {
    super('interrupted');
    this.name = 'Interrupted';
  }
}

export const say = (message) => process.stderr.write(`heavy: ${message}\n`);

export function duration(ms) {
  const seconds = Math.max(0, Math.round(ms / 1000));
  if (seconds < 60) return `${seconds}s`;
  return `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, '0')}s`;
}

export function pidAlive(pid) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
}

function open(dbPath) {
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA busy_timeout=5000');
  db.exec(`CREATE TABLE IF NOT EXISTS turns (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    pid INTEGER NOT NULL,
    child_pid INTEGER,
    folder TEXT NOT NULL,
    command TEXT NOT NULL,
    queued_at INTEGER NOT NULL,
    started_at INTEGER,
    beat INTEGER NOT NULL DEFAULT 0
  )`);
  return db;
}

function transaction(db, work) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // The failed statement already ended the transaction.
    }
    throw error;
  }
}

const isBusy = (error) => /locked|busy/i.test(error.message);

/** For the few writes that must land, on top of SQLite's own five second wait. */
function insist(work) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return work();
    } catch (error) {
      if (!isBusy(error) || attempt >= 6) throw error;
    }
  }
}

const remove = (db, id) =>
  insist(() => transaction(db, () => db.prepare('DELETE FROM turns WHERE id = ?').run(id)));

export function listTurns(dbPath = queuePath()) {
  if (!existsSync(dbPath)) return [];
  const db = open(dbPath);
  try {
    return db.prepare('SELECT * FROM turns ORDER BY id').all();
  } finally {
    db.close();
  }
}

/**
 * True once a row's beat has stood still for `samples` looks at least `gapMs`
 * apart, which means its pid now belongs to some other program. Looks are
 * counted rather than time, so waking a sleeping laptop frees nothing.
 */
export function staleDetector({ samples = 60, gapMs = 1000 } = {}) {
  const seen = new Map();
  return (row, now = Date.now()) => {
    const last = seen.get(row.id);
    if (!last || last.beat !== row.beat) {
      seen.set(row.id, { beat: row.beat, at: now, count: 0 });
      return false;
    }
    if (now - last.at >= gapMs) {
      last.count += 1;
      last.at = now;
    }
    return last.count >= samples;
  };
}

/** Live processes started since `since` that descend from one of the `roots`. */
export function descendants(table, roots, since) {
  const found = new Map();
  const parents = roots.filter(Boolean);
  for (const parent of parents) {
    for (const entry of table) {
      if (entry.ppid !== parent || entry.created < since) continue;
      if (entry.pid === process.pid || found.has(entry.pid)) continue;
      found.set(entry.pid, entry);
      parents.push(entry.pid);
    }
  }
  // turbo leaves a daemon behind on purpose; it runs nothing of the old command.
  return [...found.values()].filter((entry) => !/turbo.*\bdaemon\b/i.test(entry.command));
}

const SNAPSHOT = `$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Get-CimInstance Win32_Process | ForEach-Object {
  [pscustomobject]@{
    pid = $_.ProcessId
    ppid = $_.ParentProcessId
    created = if ($_.CreationDate) { ([DateTimeOffset]$_.CreationDate).ToUnixTimeMilliseconds() } else { 0 }
    command = if ($_.CommandLine -match 'turbo') { $_.CommandLine } else { '' }
  }
} | ConvertTo-Json -Compress`;

function windowsProcesses() {
  return new Promise((done, fail) => {
    execFile(
      'powershell',
      ['-NoProfile', '-NonInteractive', '-Command', SNAPSHOT],
      { maxBuffer: 32 * 1024 * 1024, timeout: 30_000, windowsHide: true },
      (error, stdout) => {
        if (error) return fail(error);
        try {
          done([JSON.parse(stdout)].flat());
        } catch (parseError) {
          fail(parseError);
        }
      },
    );
  });
}

/**
 * What a dead holder left running. `error` means the answer is unknown, which
 * callers must treat as "something may still be running".
 */
export async function leftovers(row) {
  if (process.platform !== 'win32') {
    return { pids: pidAlive(row.child_pid) ? [row.child_pid] : [] };
  }
  try {
    const table = await windowsProcesses();
    const found = descendants(table, [row.pid, row.child_pid], row.started_at - 2000);
    const ids = new Set(found.map((entry) => entry.pid));
    // Tops of each surviving tree first, since taskkill /T takes the rest.
    found.sort((a, b) => Number(ids.has(a.ppid)) - Number(ids.has(b.ppid)));
    return { pids: found.map((entry) => entry.pid) };
  } catch (error) {
    return { pids: [], error };
  }
}

export function killTree(pid) {
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });
    return;
  }
  const ps = spawnSync('ps', ['-A', '-o', 'pid=,ppid='], { encoding: 'utf8' });
  const table = (ps.stdout ?? '')
    .trim()
    .split('\n')
    .map((line) => line.trim().split(/\s+/).map(Number));
  const tree = [pid];
  for (const parent of tree) {
    for (const [child, ppid] of table) if (ppid === parent) tree.push(child);
  }
  for (const target of tree) {
    try {
      process.kill(target, 'SIGKILL');
    } catch {
      // Already gone.
    }
  }
}

/** The turn an outer heavy.mjs already holds for us, or null. */
export function inheritedTurn(dbPath = queuePath()) {
  const id = Number(process.env[TURN_ENV]);
  if (!Number.isInteger(id) || id <= 0) return null;
  return listTurns(dbPath).some((row) => row.id === id && row.started_at !== null) ? id : null;
}

const pause = (ms, signal) =>
  new Promise((done) => {
    if (signal?.aborted) return done();
    const finish = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', finish);
      done();
    };
    const timer = setTimeout(finish, ms);
    signal?.addEventListener('abort', finish);
  });

function waitingMessage(ahead, orphan) {
  const [head] = ahead;
  if (orphan?.error) {
    return (
      `the holder of the turn (pid ${head.pid}) has died, but the running processes could ` +
      `not be listed (${orphan.error.message.split('\n')[0]}), so the turn stays taken. ` +
      `Still trying.`
    );
  }
  if (orphan) {
    const kill = orphan.pids.map((pid) => `taskkill /PID ${pid} /T /F`);
    const stop = process.platform === 'win32' ? kill[0] : `kill ${orphan.pids[0]}`;
    return (
      `the holder of the turn (pid ${head.pid}) died, but its command still runs ` +
      `(pid ${orphan.pids.join(', ')}): ${head.command} in ${head.folder}. ` +
      `Wait for it to finish, or stop it with: ${stop}`
    );
  }
  const place = ahead.length === 1 ? 'next in line' : `${ahead.length} ahead of you`;
  const state = head.started_at ? 'Running now' : 'About to run';
  const since = duration(Date.now() - (head.started_at ?? head.queued_at));
  return (
    `waiting for a turn (${place}). ${state}: ${head.command} in ${head.folder}, ` +
    `pid ${head.pid}, for ${since}. It starts by itself.`
  );
}

/**
 * Joins the queue and resolves once this process holds the turn. Aborting
 * `signal` leaves the queue and rejects with `Interrupted`.
 */
export async function takeTurn({
  dbPath = queuePath(),
  command,
  folder = process.cwd(),
  signal,
} = {}) {
  const db = open(dbPath);
  const enqueue = () =>
    insist(() =>
      transaction(db, () =>
        Number(
          db
            .prepare('INSERT INTO turns (pid, folder, command, queued_at) VALUES (?, ?, ?, ?)')
            .run(process.pid, folder, command, Date.now()).lastInsertRowid,
        ),
      ),
    );
  let id = enqueue();
  const beat = setInterval(() => {
    try {
      db.prepare('UPDATE turns SET beat = beat + 1 WHERE id = ?').run(id);
    } catch {
      // Busy: the next beat is two seconds away.
    }
  }, BEAT_MS);
  beat.unref();

  const leave = () => {
    clearInterval(beat);
    remove(db, id);
    db.close();
  };

  const isStale = staleDetector();
  let lastSnapshot = 0;
  let orphan = null;
  let notice = { at: 0, kind: null };

  /** Deletes a row ahead of us if nothing is left of its owner. */
  async function clearIfDead(row) {
    if (pidAlive(row.pid) && !isStale(row)) return false;
    // Read again: the owner may have recorded its child just before dying.
    const current = db.prepare('SELECT * FROM turns WHERE id = ?').get(row.id);
    if (!current) return true;
    if (current.started_at !== null) {
      if (Date.now() - lastSnapshot < SNAPSHOT_MS) return false;
      lastSnapshot = Date.now();
      const result = await leftovers(current);
      if (result.error || result.pids.length > 0) {
        orphan = { id: row.id, ...result };
        return false;
      }
      say(`recovered a turn from a holder that died (pid ${row.pid}: ${row.command}).`);
    }
    remove(db, row.id);
    return true;
  }

  try {
    while (!signal?.aborted) {
      try {
        const rows = transaction(db, () => {
          const all = db.prepare('SELECT * FROM turns ORDER BY id').all();
          if (all[0]?.id === id) {
            db.prepare('UPDATE turns SET started_at = ? WHERE id = ?').run(Date.now(), id);
          }
          return all;
        });
        if (!rows.some((row) => row.id === id)) {
          say('lost my place in the queue (this process looked stuck); joining again at the back.');
          id = enqueue();
          continue;
        }
        if (rows[0].id === id) {
          return {
            id,
            setChild(pid) {
              insist(() =>
                db.prepare('UPDATE turns SET child_pid = ? WHERE id = ?').run(pid ?? null, id),
              );
            },
            release: leave,
          };
        }
        const ahead = rows.filter((row) => row.id < id);
        let cleared = false;
        for (const row of ahead) cleared = (await clearIfDead(row)) || cleared;
        if (cleared) continue;
        const held = orphan?.id === ahead[0].id ? orphan : null;
        const kind = held ? 'orphan' : 'busy';
        if (kind !== notice.kind || Date.now() - notice.at >= NOTICE_MS) {
          say(waitingMessage(ahead, held));
          notice = { at: Date.now(), kind };
        }
      } catch (error) {
        if (!isBusy(error)) throw error;
      }
      await pause(POLL_MS, signal);
    }
    throw new Interrupted();
  } catch (error) {
    leave();
    throw error;
  }
}

const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK'];

/**
 * Runs `work(signal)` while holding a turn, for work done inside this process.
 * The first Ctrl+C aborts `signal` so the work can stop cleanly; a second one
 * releases the turn and exits.
 */
export async function withTurn(label, work, { dbPath = queuePath() } = {}) {
  const stop = new AbortController();
  if (inheritedTurn(dbPath)) return work(stop.signal);
  let turn = null;
  let presses = 0;
  const interrupt = () => {
    presses += 1;
    stop.abort();
    if (presses > 1) {
      turn?.release();
      process.exit(130);
    }
  };
  for (const name of SIGNALS) process.on(name, interrupt);
  try {
    turn = await takeTurn({ dbPath, command: label, signal: stop.signal });
    const result = await work(stop.signal);
    if (stop.signal.aborted) throw new Interrupted();
    return result;
  } finally {
    turn?.release();
    for (const name of SIGNALS) process.off(name, interrupt);
  }
}
