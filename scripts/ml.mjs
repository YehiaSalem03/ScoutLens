#!/usr/bin/env node
/**
 * Runs `python -m ml <args>` from this folder's data/ml.
 *   node scripts/ml.mjs all        (pnpm ml:all)
 *   node scripts/ml.mjs gate       (pnpm ml:gate)
 *
 * Design position: a worktree borrows the main folder's virtualenv when it has
 * none, but never its code. The working directory stays this folder's data/ml,
 * so `-m ml` loads the branch being worked on, not whatever main has.
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { mainFolder, ROOT } from './lib/repo.mjs';

const ML_DIR = join(ROOT, 'data', 'ml');

function venvPython(folder) {
  const venv = join(folder, 'data', 'ml', '.venv');
  return [join(venv, 'Scripts', 'python.exe'), join(venv, 'bin', 'python')].find((path) =>
    existsSync(path),
  );
}

function mainPython() {
  try {
    return venvPython(mainFolder());
  } catch {
    // Not a git checkout (a source archive, say), so there is no main folder to ask.
    return undefined;
  }
}

let python = venvPython(ROOT);
if (!python) {
  python = mainPython();
  if (python) console.error(`ml: no .venv in this folder, using the main folder's: ${python}`);
}
python ??= 'python';

const result = spawnSync(python, ['-m', 'ml', ...process.argv.slice(2)], {
  cwd: ML_DIR,
  stdio: 'inherit',
});
if (result.error) {
  console.error(
    `ml: could not start ${python} (${result.error.code ?? result.error.message}). ` +
      'Create data/ml/.venv or put python on PATH, then run again.',
  );
}
process.exitCode = result.status ?? 1;
