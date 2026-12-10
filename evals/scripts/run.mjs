// Picks the eval mode from the flag and runs the suite under Vitest (see src/run.eval.ts).
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const argv = process.argv.slice(2);
const flags = new Set(argv);
// `--k N` or `--k=N`: runs per question, for pass^k (live and record only).
const kIndex = argv.findIndex((a) => a === '--k' || a.startsWith('--k='));
const k =
  kIndex < 0 ? '1' : argv[kIndex].includes('=') ? argv[kIndex].split('=')[1] : argv[kIndex + 1];
if (!/^\d+$/.test(k ?? '') || Number(k) < 1) {
  console.error('--k needs a whole number of at least 1, for example --k 3');
  process.exit(2);
}
const mode = flags.has('--live') ? 'live' : flags.has('--record') ? 'record' : 'fixtures';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const vitest = resolve(root, 'node_modules', 'vitest', 'vitest.mjs');
if (flags.has('--judge') && mode !== 'live')
  console.warn('--judge only runs with --live; ignoring it.');
const result = spawnSync(process.execPath, [vitest, 'run', '-c', 'vitest.eval.config.ts'], {
  cwd: root,
  stdio: 'inherit',
  env: {
    ...process.env,
    EVAL_MODE: mode,
    EVAL_K: k,
    ...(flags.has('--judge') ? { EVAL_JUDGE: '1' } : {}),
  },
});
process.exit(result.status ?? 1);
