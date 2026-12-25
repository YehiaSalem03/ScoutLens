// Prints today's AI requests per key and model, read from the usage ledger.
// Only slot names ("gemini#2") and model names are printed: the ledger holds no key, and nothing
// from the env is shown. Each provider's day is its own, as in src/ai/llm/days.ts.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

if (existsSync('.env')) process.loadEnvFile('.env');
const dir = process.env.LLM_LEDGER_DIR || join(process.env.DATA_DIR || '../../data', 'llm_logs');
const file = join(dir, 'llm_usage.jsonl');
const zones = { gemini: 'America/Los_Angeles', groq: 'UTC' };
const dayOf = (provider, at) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: zones[provider] }).format(at);

const lanes = new Map();
for (const line of existsSync(file) ? readFileSync(file, 'utf8').split('\n') : []) {
  let row;
  try {
    row = JSON.parse(line);
  } catch {
    continue; // a blank or half-written line
  }
  const at = new Date(row.ts);
  if (!Object.hasOwn(zones, row.provider) || Number.isNaN(at.getTime())) continue;
  if (dayOf(row.provider, at) !== dayOf(row.provider, new Date())) continue;
  const key = `${row.slot || row.provider} ${row.model}`;
  const lane = lanes.get(key) ?? { slot: row.slot || row.provider, model: row.model, requests: 0 };
  lane.requests += 1;
  lanes.set(key, lane);
}

if (lanes.size === 0) {
  console.log('No AI requests today.');
} else {
  const rows = [...lanes.values()].sort(
    (a, b) => a.model.localeCompare(b.model) || a.slot.localeCompare(b.slot),
  );
  const width = Math.max(5, ...rows.map((r) => r.model.length));
  console.log(`${'Key'.padEnd(10)}${'Model'.padEnd(width + 2)}Requests`);
  for (const r of rows)
    console.log(`${r.slot.padEnd(10)}${r.model.padEnd(width + 2)}${r.requests}`);
}
