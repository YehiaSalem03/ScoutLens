#!/usr/bin/env node
/**
 * Makes and removes the folders that phases work in side by side, each on its
 * own branch with its own packages and its own copy of the data.
 *   node scripts/worktree.mjs add <name> [--branch <branch>] [--no-data]
 *   node scripts/worktree.mjs remove <name>
 *
 * Design position: data is copied, never linked, and `remove` has no --force.
 * The failure it prevents is deleting a folder that held the only copy of
 * something, or deleting through a link into the main folder's data. Anything
 * git or a rebuild cannot bring back is a reason to refuse.
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import {
  copyFile,
  mkdir,
  readFile,
  readdir,
  readlink,
  realpath,
  rm,
  stat,
  statfs,
  unlink,
} from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { canonical, git, isInside, mainFolder, spawnSpec, worktrees } from './lib/repo.mjs';
import { Interrupted, leftovers, listTurns, pidAlive, withTurn } from './lib/turns.mjs';

const USAGE = `Usage:
  node scripts/worktree.mjs add <name> [--branch <branch>] [--no-data]
  node scripts/worktree.mjs remove <name>
`;

const NAME = /^[a-z0-9][a-z0-9-]*$/;
const DATA_FOLDERS = ['data/raw', 'data/build', 'data/review'];
const SPARE_BYTES = 500 * 1024 * 1024;

/** Folders a build, a test run or an install recreates. */
const REGENERABLE_FOLDERS = new Set(
  (
    'node_modules dist .next .turbo coverage __pycache__ .pytest_cache ' +
    'test-results playwright-report .mypy_cache .ruff_cache'
  ).split(' '),
);
const REGENERABLE_TREES = ['data/raw/', 'data/build/', 'data/frozen/', 'data/ml/.cache/'];

const say = (message) => console.log(`worktree: ${message}`);

class Refusal extends Error {}

const branchExists = (branch) =>
  spawnSync('git', ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`], {
    cwd: mainFolder(),
  }).status === 0;

const size = (bytes) =>
  bytes >= 1024 ** 3
    ? `${(bytes / 1024 ** 3).toFixed(1)} GB`
    : `${(bytes / 1024 ** 2).toFixed(1)} MB`;

const isSecret = (name) => /\.env($|\.)/i.test(name) && name !== '.env.example';

/** Every folder and file under `root`, reading through links, without any .env. */
async function survey(root) {
  const folders = [];
  const files = [];
  async function visit(folder, above) {
    const real = await realpath(join(root, folder));
    if (above.has(real)) return; // A link back up the tree.
    folders.push(folder);
    for (const name of await readdir(join(root, folder))) {
      if (isSecret(name)) continue;
      const path = join(folder, name);
      const info = await stat(join(root, path));
      if (info.isDirectory()) await visit(path, new Set([...above, real]));
      else files.push({ path, size: info.size });
    }
  }
  await visit('', new Set());
  return { folders, files, bytes: files.reduce((total, file) => total + file.size, 0) };
}

/** A few at a time with plain copyFile: fs.cp has crash bugs on Windows. */
async function copyFiles(files, from, to, signal) {
  let next = 0;
  const worker = async () => {
    while (next < files.length && !signal.aborted) {
      const { path } = files[next++];
      await copyFile(join(from, path), join(to, path));
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  if (signal.aborted) throw new Interrupted();
}

async function copyData(main, folder, signal) {
  const sources = [];
  for (const name of DATA_FOLDERS) {
    const from = join(main, name);
    if (!existsSync(from)) {
      say(`warning: ${name} is missing in ${main}, so it was not copied.`);
      continue;
    }
    sources.push({ name, from, to: join(folder, name), ...(await survey(from)) });
  }

  const needed = sources.reduce((total, source) => total + source.bytes, 0);
  const disk = await statfs(folder);
  const free = disk.bavail * disk.bsize;
  if (free < needed + SPARE_BYTES) {
    throw new Error(
      `not enough disk space: the data is ${size(needed)} and ${size(free)} is free. ` +
        `Free some space, or use --no-data.`,
    );
  }

  const copied = [];
  for (const source of sources) {
    say(`copying ${source.name} (${source.files.length} files, ${size(source.bytes)})`);
    for (const path of source.folders) await mkdir(join(source.to, path), { recursive: true });
    await copyFiles(source.files, source.from, source.to, signal);
    const result = await survey(source.to);
    if (result.files.length !== source.files.length || result.bytes !== source.bytes) {
      throw new Error(
        `the copy of ${source.name} does not match: ${source.files.length} files and ` +
          `${source.bytes} bytes in ${source.from}, ${result.files.length} files and ` +
          `${result.bytes} bytes in ${source.to}. Do not use that data.`,
      );
    }
    copied.push(`${source.name}: ${result.files.length} files, ${size(result.bytes)}`);
  }
  return copied;
}

function install(folder) {
  const spec = spawnSpec('pnpm', ['install', '--frozen-lockfile']);
  if (!spec) throw new Error('pnpm is not on PATH.');
  const result = spawnSync(spec.file, spec.args, {
    ...spec.options,
    cwd: folder,
    stdio: 'inherit',
  });
  if (result.error) throw new Error(`could not run pnpm: ${result.error.message}`);
  if (result.status !== 0) throw new Error(`pnpm install failed (exit ${result.status}).`);
}

async function add(name, { branch = name, 'no-data': noData = false }) {
  const main = mainFolder();
  const folder = join(`${main}-wt`, name);
  if (existsSync(folder)) {
    throw new Refusal(`${folder} already exists. Pick another name, or remove that one first.`);
  }
  if (spawnSync('git', ['check-ref-format', '--branch', branch]).status !== 0) {
    throw new Refusal(`"${branch}" is not a valid branch name.`);
  }
  if (branchExists(branch)) {
    throw new Refusal(`branch ${branch} already exists. Pick another with --branch.`);
  }
  if (!branchExists('main')) throw new Refusal('there is no local main branch to start from.');

  git(['worktree', 'add', '-b', branch, folder, 'refs/heads/main'], main);

  let copied = [];
  try {
    install(folder);
    if (!noData) {
      // A rebuild takes a turn too, so a half-written database is never copied.
      copied = await withTurn(`copy data for worktree ${name}`, (signal) =>
        copyData(main, folder, signal),
      );
    }
  } catch (error) {
    const what = error instanceof Interrupted ? 'interrupted.' : error.message;
    console.error(
      `worktree: ${what}\n` +
        `The folder ${folder} and the branch ${branch} exist. Nothing was deleted.\n` +
        `To start over: node scripts/worktree.mjs remove ${name}, then git branch -d ${branch}`,
    );
    return error instanceof Interrupted ? 130 : 1;
  }

  say(`ready.\n  folder: ${folder}\n  branch: ${branch} (new, from main)`);
  if (noData) console.log('  data: not copied (--no-data)');
  for (const line of copied) console.log(`  ${line}`);
  console.log('apps/api/.env was not copied because it holds keys.');
  console.log(`The Python .venv is not copied: it is found in ${join(main, 'data/ml/.venv')}.`);
  return 0;
}

const few = (items, limit = 10) => {
  const shown = items.slice(0, limit).map((item) => `\n    ${item}`);
  if (items.length > limit) shown.push(`\n    and ${items.length - limit} more`);
  return shown.join('');
};

function regenerable(path) {
  const parts = path.split('/').filter(Boolean);
  if (!path.endsWith('/')) parts.pop();
  return (
    parts.some((part) => REGENERABLE_FOLDERS.has(part)) ||
    REGENERABLE_TREES.some((tree) => path.startsWith(tree)) ||
    path.endsWith('.tsbuildinfo')
  );
}

async function sameContent(one, other) {
  try {
    return (await readFile(one)).equals(await readFile(other));
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

/** Review files that the main folder does not hold in the same form. */
async function onlyHere(path, folder, main) {
  if (!path.endsWith('/')) {
    return (await sameContent(join(folder, path), join(main, path))) ? [] : [path];
  }
  const found = [];
  for (const entry of await readdir(join(folder, path), { withFileTypes: true })) {
    if (entry.isSymbolicLink()) continue; // Reported with the other links.
    const child = `${path}${entry.name}${entry.isDirectory() ? '/' : ''}`;
    found.push(...(await onlyHere(child, folder, main)));
  }
  return found;
}

/** Every symlink and junction under `folder`, without ever stepping into one. */
async function findLinks(folder) {
  const links = [];
  async function visit(path) {
    const entries = await readdir(path, { withFileTypes: true });
    await Promise.all(
      entries.map((entry) => {
        const child = join(path, entry.name);
        if (entry.isSymbolicLink()) links.push(child);
        else if (entry.isDirectory()) return visit(child);
        return undefined;
      }),
    );
  }
  await visit(folder);
  return links.sort();
}

/** pnpm links packages inside node_modules; a link anywhere else is not ours to delete. */
async function unsafeLinks(links, folder) {
  const unsafe = [];
  for (const link of links) {
    let target;
    try {
      target = await realpath(link);
    } catch {
      target = resolve(dirname(link), await readlink(link));
    }
    const path = relative(folder, link).split(sep);
    if (!path.slice(0, -1).includes('node_modules') || !isInside(target, folder)) {
      unsafe.push(`${path.join('/')} -> ${target}`);
    }
  }
  return unsafe;
}

async function turnsFrom(folder) {
  const live = [];
  for (const row of listTurns()) {
    if (!isInside(row.folder, folder)) continue;
    let running = pidAlive(row.pid);
    if (!running && row.started_at !== null) {
      const left = await leftovers(row);
      running = Boolean(left.error) || left.pids.length > 0;
    }
    if (running) live.push(`${row.command} (pid ${row.pid})`);
  }
  return live;
}

async function reasonsToKeep(entry, folder, main, links) {
  const reasons = [];
  if (isInside(process.cwd(), folder)) {
    reasons.push('you are inside it. Change to another folder first.');
  }

  const changes = git(['status', '--porcelain', '--untracked-files=all'], folder)
    .split('\n')
    .filter(Boolean);
  if (changes.length > 0) {
    reasons.push(`uncommitted or untracked files. Commit or delete them:${few(changes)}`);
  }

  const merged = spawnSync('git', ['merge-base', '--is-ancestor', 'HEAD', 'refs/heads/main'], {
    cwd: folder,
  });
  if (merged.status !== 0) {
    const commits = git(['log', '--oneline', 'refs/heads/main..HEAD'], folder).trim().split('\n');
    reasons.push(`commits that are not in main. Merge them first:${few(commits)}`);
  }

  if (entry.locked !== null) {
    const why = entry.locked ? ` (${entry.locked})` : '';
    reasons.push(`it is locked${why}. Unlock it with: git worktree unlock ${folder}`);
  }

  const turns = await turnsFrom(folder);
  if (turns.length > 0) {
    reasons.push(`it has a turn running or waiting. Let it finish:${few(turns)}`);
  }

  const ignored = git(
    ['status', '--porcelain', '-z', '--ignored=matching', '--untracked-files=all'],
    folder,
  )
    .split('\0')
    .filter((line) => line.startsWith('!! '))
    .map((line) => line.slice(3));
  const precious = [];
  const review = [];
  for (const path of ignored) {
    if (path.startsWith('data/review/')) review.push(...(await onlyHere(path, folder, main)));
    else if (!regenerable(path)) precious.push(path);
  }
  if (precious.length > 0) {
    reasons.push(`ignored files that cannot be rebuilt. Move or delete them:${few(precious)}`);
  }
  if (review.length > 0) {
    reasons.push(
      `review files that differ from the main folder's or are missing there. ` +
        `Copy them across:${few(review)}`,
    );
  }

  const unsafe = await unsafeLinks(links, folder);
  if (unsafe.length > 0) {
    reasons.push(`links that could lead a delete elsewhere. Remove the links:${few(unsafe)}`);
  }
  return reasons;
}

async function remove(name) {
  const main = mainFolder();
  const folder = join(`${main}-wt`, name);
  const entry = worktrees().find((tree) => canonical(tree.path) === canonical(folder));
  if (!entry) {
    throw new Refusal(
      `${folder} is not a worktree of this repository. git worktree list shows the ones that are.`,
    );
  }
  if (!existsSync(folder)) {
    throw new Refusal(`${folder} is already gone. Run: git worktree prune`);
  }

  const links = await findLinks(folder);
  const reasons = await reasonsToKeep(entry, folder, main, links);
  if (reasons.length > 0) {
    console.error(`worktree: not removing ${folder}. Nothing was changed.`);
    for (const reason of reasons) console.error(`- ${reason}`);
    return 1;
  }

  try {
    // Links go first, so the recursive delete below cannot meet one.
    for (const link of links) await unlink(link);
    for (const child of await readdir(folder)) {
      if (child === '.git') continue;
      await rm(join(folder, child), { recursive: true, force: true, maxRetries: 5 });
    }
    git(['worktree', 'remove', '--force', folder], main);
  } catch (error) {
    console.error(
      `worktree: stopped part way through deleting ${folder}: ${error.message}\n` +
        `Its links are removed first and everything in it could be discarded. Close whatever ` +
        `is using the folder, then run: git worktree remove --force ${folder}`,
    );
    return 1;
  }
  say(`removed ${folder}.`);
  if (entry.branch) say(`the branch is kept. Delete it with: git branch -d ${entry.branch}`);
  return 0;
}

async function main(argv) {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: { branch: { type: 'string' }, 'no-data': { type: 'boolean' } },
    });
  } catch {
    parsed = { positionals: [], values: {} };
  }
  const [action, name, ...extra] = parsed.positionals;
  const flags = Object.keys(parsed.values).length;
  const known = action === 'add' || (action === 'remove' && flags === 0);
  if (!known || !name || extra.length > 0) {
    process.stderr.write(USAGE);
    return 2;
  }
  if (!NAME.test(name)) {
    throw new Refusal(`"${name}" is not a valid name. Use lower-case letters, digits and hyphens.`);
  }
  return action === 'add' ? add(name, parsed.values) : remove(name);
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (error) {
  console.error(`worktree: ${error instanceof Refusal ? error.message : error.stack}`);
  process.exitCode = 1;
}
