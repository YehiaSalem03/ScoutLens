// Picks the eval mode from the flag and runs the suite under Vitest (see src/run.eval.ts).
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const argv = process.argv.slice(2);
const flags = new Set(argv);
// `--name value` or `--name=value`; undefined when the flag is absent.
function option(name) {
  const i = argv.findIndex((a) => a === name || a.startsWith(`${name}=`));
  if (i < 0) return undefined;
  return argv[i].includes('=') ? argv[i].slice(name.length + 1) : argv[i + 1];
}
function fail(message) {
  console.error(message);
  process.exit(2);
}
function wholeNumber(name, example) {
  const v = option(name);
  if (v === undefined) return undefined;
  if (!/^\d+$/.test(v) || Number(v) < 1)
    fail(`${name} needs a whole number of at least 1, for example ${name} ${example}`);
  return v;
}
// `--k N`: runs per question, for pass^k (live and record only).
const k = wholeNumber('--k', '3') ?? '1';
const rpm = wholeNumber('--rpm', '10');
const tpm = wholeNumber('--tpm', '6000');
const only = option('--only');
if (only !== undefined && only.trim() === '')
  fail('--only needs ids, categories or tags, for example --only h2h');
const label = option('--label');
if (label !== undefined && !/^[A-Za-z0-9._-]+$/.test(label))
  fail(
    '--label may use letters, digits, dot, dash and underscore only, for example --label gemini',
  );
const providers = option('--providers');
if (providers !== undefined) {
  const ids = providers.split(',').map((p) => p.trim());
  if (ids.some((p) => p !== 'groq' && p !== 'gemini'))
    fail('--providers is a comma list of groq and gemini, for example --providers gemini,groq');
}
const mode = flags.has('--live') ? 'live' : flags.has('--record') ? 'record' : 'fixtures';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const vitest = resolve(root, 'node_modules', 'vitest', 'vitest.mjs');
if (flags.has('--judge') && mode !== 'live')
  console.warn('--judge only runs with --live; ignoring it.');
if (mode !== 'live') {
  for (const [name, value] of [
    ['--rpm', rpm],
    ['--tpm', tpm],
    ['--label', label],
    ['--providers', providers],
  ])
    if (value !== undefined) console.warn(`${name} only applies with --live; ignoring it.`);
}
const result = spawnSync(process.execPath, [vitest, 'run', '-c', 'vitest.eval.config.ts'], {
  cwd: root,
  stdio: 'inherit',
  env: {
    ...process.env,
    EVAL_MODE: mode,
    EVAL_K: k,
    ...(flags.has('--judge') ? { EVAL_JUDGE: '1' } : {}),
    ...(only !== undefined ? { EVAL_ONLY: only } : {}),
    ...(mode === 'live' && rpm ? { EVAL_RPM: rpm } : {}),
    ...(mode === 'live' && tpm ? { EVAL_TPM: tpm } : {}),
    ...(mode === 'live' && label ? { EVAL_LABEL: label } : {}),
    ...(mode === 'live' && providers
      ? { LLM_AGENT_PROVIDERS: providers, LLM_NARRATE_PROVIDERS: providers }
      : {}),
  },
});
process.exit(result.status ?? 1);
