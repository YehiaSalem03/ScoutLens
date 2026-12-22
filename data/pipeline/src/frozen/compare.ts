/**
 * Says whether two frozen builds came out the same.
 *
 * Design position: numbers are compared with a tolerance because a refit may move the last bits of a float, and a
 * model id hashes those bits, so differing ids are reported apart from differing values. Only file names, keys,
 * counts and sizes of differences leave this module: database comparisons carry player ids and values, which are
 * dropped before anything is printed.
 */
import { readdir, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';

const TOLERANCE = 1e-6;
const MODEL_ID = /^(xg|xgot|xt|vaep|shrink|sim|roles)(-[a-z]+)*-[0-9a-f]{8}$/;
const ID_COLUMNS = new Set(['data_version', 'xg_model_id', 'xt_grid_id', 'roles_id']);

/** The lines of compare-db.mjs that hold table and column names and counts, and nothing from a row. */
export function compareDbSummary(output: string): string[] {
  const safe = [
    /^\S+: rows \d+ -> \d+; \d+ added, \d+ removed, \d+ different$/,
    /^ {2}column \S+: \d+ differ$/,
    /^ {2}column (added|removed|type): /,
    /^(table|view) (added|removed): /,
    /^Unchanged tables \(\d+\): /,
    /^(No differences\.|The two files differ\.)$/,
  ];
  return output.split(/\r?\n/).filter((line) => safe.some((pattern) => pattern.test(line)));
}

/** Differences beyond the id columns of meta, which may only move when a model id did. */
export function databaseDifferences(summary: string[], idsMoved: boolean): string[] {
  const failures: string[] = [];
  let table = '';
  let explained = 0;
  for (const line of summary) {
    const head = /^(\S+): rows (\d+) -> (\d+); (\d+) added, (\d+) removed/.exec(line);
    if (head) {
      table = head[1] as string;
      const sameRows = head[2] === head[3] && head[4] === '0' && head[5] === '0';
      if (table === 'meta' && sameRows && idsMoved) explained += 1;
      else failures.push(line);
      continue;
    }
    const column = /^ {2}column (\S+): \d+ differ$/.exec(line);
    if (column && table === 'meta' && idsMoved && ID_COLUMNS.has(column[1] as string)) continue;
    if (column || /^ {2}column /.test(line)) failures.push(`${table} ${line.trim()}`);
    else if (/^(table|view) (added|removed)/.test(line)) failures.push(line);
  }
  if (summary.length === 0) failures.push('compare-db gave no result');
  else if (explained === 0 && failures.length === 0 && !summary.includes('No differences.'))
    failures.push('compare-db says the two databases differ');
  return failures;
}

export interface ExportComparison {
  differences: string[];
  ids: string[];
  /** The largest relative gap between two numbers, and where it is. */
  largest: { gap: number; where: string };
}

async function listFiles(root: string, folder = root): Promise<string[]> {
  const found: string[] = [];
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) found.push(...(await listFiles(root, path)));
    else found.push(relative(root, path).replaceAll('\\', '/'));
  }
  return found.sort();
}

function compareJson(a: unknown, b: unknown, where: string, into: ExportComparison): void {
  if (typeof a === 'number' && typeof b === 'number') {
    const gap = Math.abs(a - b) / Math.max(1, Math.abs(a), Math.abs(b));
    if (gap > into.largest.gap) into.largest = { gap, where };
    if (gap > TOLERANCE)
      into.differences.push(`${where}: numbers differ by ${gap.toExponential(2)}`);
    return;
  }
  if (typeof a === 'string' && typeof b === 'string') {
    if (a === b) return;
    if (MODEL_ID.test(a) && MODEL_ID.test(b)) into.ids.push(`${where}: ${a} / ${b}`);
    else into.differences.push(`${where}: text differs`);
    return;
  }
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') {
    if (a !== b) into.differences.push(`${where}: values differ`);
    return;
  }
  const one = a as Record<string, unknown>;
  const two = b as Record<string, unknown>;
  for (const key of new Set([...Object.keys(one), ...Object.keys(two)])) {
    if (!(key in one) || !(key in two)) into.differences.push(`${where}.${key}: on one side only`);
    else compareJson(one[key], two[key], `${where}.${key}`, into);
  }
}

export async function compareExports(first: string, second: string): Promise<ExportComparison> {
  const result: ExportComparison = { differences: [], ids: [], largest: { gap: 0, where: '' } };
  const [names, others] = await Promise.all([listFiles(first), listFiles(second)]);
  for (const name of new Set([...names, ...others])) {
    if (!names.includes(name) || !others.includes(name)) {
      result.differences.push(`${name}: in one build only`);
      continue;
    }
    const [a, b] = await Promise.all([readFile(join(first, name)), readFile(join(second, name))]);
    if (a.equals(b)) continue;
    if (name.endsWith('.json'))
      compareJson(JSON.parse(a.toString('utf8')), JSON.parse(b.toString('utf8')), name, result);
    else result.differences.push(`${name}: bytes differ`);
  }
  return result;
}
