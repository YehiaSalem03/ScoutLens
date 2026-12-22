/**
 * Lookups the repo scripts share: this folder, the shared git folder, the other
 * worktrees, and how to start a command on Windows.
 *
 * Design position: everything is asked of git on each call rather than built
 * from folder names, so a script gives the same answer from any worktree and a
 * test that copies scripts/ into a temp repo never reaches the real one.
 */
import { spawnSync } from 'node:child_process';
import { accessSync, constants, realpathSync, statSync } from 'node:fs';
import { delimiter, dirname, extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The folder these scripts belong to, not the folder the caller is in. */
export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

export function git(args, cwd = ROOT) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`git ${args.join(' ')} failed: ${result.stderr.trim()}`);
  }
  return result.stdout;
}

/** The .git folder every worktree of this repository shares. */
export function commonGitDir() {
  return resolve(git(['rev-parse', '--path-format=absolute', '--git-common-dir']).trim());
}

export function worktrees() {
  return git(['worktree', 'list', '--porcelain'])
    .split(/\r?\n\r?\n/)
    .filter((block) => block.startsWith('worktree '))
    .map((block) => {
      const fields = new Map(
        block.split(/\r?\n/).map((line) => {
          const space = line.indexOf(' ');
          return space < 0 ? [line, ''] : [line.slice(0, space), line.slice(space + 1)];
        }),
      );
      return {
        path: resolve(fields.get('worktree')),
        head: fields.get('HEAD'),
        branch: fields.get('branch')?.replace('refs/heads/', '') ?? null,
        locked: fields.get('locked') ?? null,
      };
    });
}

/** Git lists the main worktree first, whichever folder asks. */
export const mainFolder = () => worktrees()[0].path;

/** One spelling per folder: links resolved, and case folded where Windows ignores it. */
export function canonical(path) {
  let real;
  try {
    real = realpathSync.native(path);
  } catch {
    real = resolve(path);
  }
  return process.platform === 'win32' ? real.toLowerCase() : real;
}

export function isInside(child, parent) {
  const path = relative(canonical(parent), canonical(child));
  return path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path);
}

function isProgram(file) {
  try {
    if (!statSync(file).isFile()) return false;
    if (process.platform !== 'win32') accessSync(file, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/** The file a shell would run for `command`, or null. */
export function findCommand(command) {
  const windows = process.platform === 'win32';
  let names = [command];
  if (windows) {
    const extensions = (process.env.PATHEXT ?? '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean);
    // An extensionless file next to pnpm.cmd is a sh script Windows cannot run.
    names = extensions.map((extension) => command + extension.toLowerCase());
    if (extname(command)) names.unshift(command);
  }
  const folders = /[\\/]/.test(command)
    ? ['']
    : (process.env.PATH ?? '').split(delimiter).filter(Boolean);
  for (const folder of folders) {
    for (const name of names) {
      const file = resolve(folder.replaceAll('"', ''), name);
      if (isProgram(file)) return file;
    }
  }
  return null;
}

const CMD_META = /([()\][%!^"`<>&|;, *?])/g;

/** Quote for the program's own parser, then hide every cmd.exe metacharacter. */
function cmdArgument(argument) {
  const quoted = `"${argument.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\*)$/, '$1$1')}"`;
  // Twice, because a .cmd shim hands %* to cmd.exe for a second reading.
  return quoted.replace(CMD_META, '^$1').replace(CMD_META, '^$1');
}

/**
 * What to hand to `spawn` for `command`, or null when it cannot be found.
 * Windows only starts .exe and .com files itself; pnpm and friends are .cmd
 * shims that need cmd.exe, which would otherwise read `&`, `%` or `^` in an
 * argument as its own syntax. The escaping follows cross-spawn.
 */
export function spawnSpec(command, args) {
  if (process.platform !== 'win32') return { file: command, args, options: {} };
  const file = findCommand(command);
  if (!file) return null;
  if (/\.(exe|com)$/i.test(file)) return { file, args, options: {} };
  if (args.some((argument) => /[\r\n]/.test(argument))) {
    throw new Error(`${command} runs through cmd.exe, which cannot pass a line break.`);
  }
  const line = [file.replace(CMD_META, '^$1'), ...args.map(cmdArgument)].join(' ');
  return {
    file: process.env.ComSpec ?? 'cmd.exe',
    args: ['/d', '/s', '/c', `"${line}"`],
    options: { windowsVerbatimArguments: true },
  };
}
