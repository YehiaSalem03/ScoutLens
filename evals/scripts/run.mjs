// Picks the eval mode from the flag and runs the suite under Vitest (see src/run.eval.ts).
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const flags = new Set(process.argv.slice(2));
const mode = flags.has('--live') ? 'live' : flags.has('--record') ? 'record' : 'fixtures';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const vitest = resolve(root, 'node_modules', 'vitest', 'vitest.mjs');
const result = spawnSync(process.execPath, [vitest, 'run', '-c', 'vitest.eval.config.ts'], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, EVAL_MODE: mode },
});
process.exit(result.status ?? 1);
