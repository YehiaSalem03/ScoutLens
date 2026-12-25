// `eval:real [--only S1,R4] [--limit N] [--parallel N] [--dry-run]`: see run.eval.ts. Answers are
// kept in evals/results/real/, so running it again asks only what is missing.
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const argv = process.argv.slice(2);
// `--name value` or `--name=value`; undefined when the flag is absent.
function option(name) {
  const i = argv.findIndex((a) => a === name || a.startsWith(`${name}=`));
  if (i < 0) return undefined;
  const value = argv[i].includes('=') ? argv[i].slice(name.length + 1) : argv[i + 1];
  if (!value || (name !== '--only' && !/^[1-9]\d*$/.test(value))) {
    console.error(`${name} needs ${name === '--only' ? 'question ids' : 'a whole number'}`);
    process.exit(2);
  }
  return value;
}
const env = { ...process.env };
for (const [name, variable] of [
  ['--only', 'EVAL_REAL_ONLY'],
  ['--limit', 'EVAL_REAL_LIMIT'],
  ['--parallel', 'EVAL_REAL_PARALLEL'],
]) {
  const value = option(name);
  if (value !== undefined) env[variable] = value;
}
if (argv.includes('--dry-run')) env.EVAL_REAL_DRY = '1';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const vitest = resolve(root, 'node_modules', 'vitest', 'vitest.mjs');
const result = spawnSync(process.execPath, [vitest, 'run', '-c', 'real/vitest.config.ts'], {
  cwd: root,
  stdio: 'inherit',
  env,
});
process.exit(result.status ?? 1);
