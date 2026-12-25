#!/usr/bin/env node
/**
 * Says what changed between two DuckDB files: tables, views, columns and rows.
 *   node scripts/compare-db.mjs <before.duckdb> <after.duckdb>
 * Exit code: 0 same, 1 different, 2 could not compare.
 *
 * Design position: rows are matched by key and numbers compared at 6 decimals,
 * so a rebuild that only shuffles rows or moves the last bit of a float reads as
 * unchanged, while a real shift in one metric names the column and the players.
 * SQL does the comparing because the events table has over a million rows, and
 * both files are attached read only so a comparison can never alter its evidence.
 */
import { existsSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { canonical, ROOT } from './lib/repo.mjs';

const TOLERANCE = 5e-7;
const EXAMPLES = 5;
const SIDES = ['before_db', 'after_db'];

/** For the tables the schema declares without a primary key. An empty key means one row. */
const KEYS = {
  action_value: ['event_id'],
  shot_player: ['event_id', 'player_id', 'x', 'y'],
  player_match_position: ['match_id', 'player_id', 'position'],
  substitutions: ['match_id', 'team_id', 'player_off', 'player_on'],
  player_match_metric: ['match_id', 'player_id', 'metric_id'],
  match_state_timeline: ['match_id', 'team_id', 'start_s'],
  player_vector: ['comp_season', 'player_id'],
  heatmap_bins: ['comp_season', 'player_id', 'bx', 'by'],
  meta: [],
};

/** Shown, but every rebuild changes it, so it is not a difference. */
const IGNORED = { meta: ['built_at'] };

const INTEGER = /^U?(TINYINT|SMALLINT|INTEGER|BIGINT|HUGEINT)$/;
const FRACTION = /^(FLOAT|DOUBLE|DECIMAL\([^)]*\))$/;
const FRACTION_LIST = /^(FLOAT|DOUBLE|DECIMAL\([^)]*\))\[\d*\]$/;
const TEXT = /^(VARCHAR|JSON)$/;

const ident = (name) => `"${name.replaceAll('"', '""')}"`;
const literal = (value) => `'${value.replaceAll("'", "''")}'`;
const isNumber = (type) => INTEGER.test(type) || FRACTION.test(type);

/** How to read a column on both sides and how to tell two values apart. */
function compareAs(before, after) {
  if (before === after && INTEGER.test(before)) return { kind: 'exact' };
  if (isNumber(before) && isNumber(after)) return { kind: 'number', cast: 'DOUBLE' };
  if (FRACTION_LIST.test(before) && FRACTION_LIST.test(after)) {
    return { kind: 'list', cast: 'DOUBLE[]' };
  }
  if (TEXT.test(before) && TEXT.test(after)) return { kind: 'text', cast: 'VARCHAR' };
  return before === after ? { kind: 'exact' } : { kind: 'text', cast: 'VARCHAR' };
}

const close = (a, b) =>
  `${a} IS NOT DISTINCT FROM ${b} OR coalesce(abs(${a} - ${b}) <= ${TOLERANCE}, false)`;

function differs(kind, a, b) {
  if (kind === 'number') return `NOT (${close(a, b)})`;
  if (kind === 'list') {
    const items = `list_filter(range(1, len(${a}) + 1), lambda i: NOT (${close(`${a}[i]`, `${b}[i]`)}))`;
    return `NOT (${a} IS NOT DISTINCT FROM ${b} OR coalesce(len(${a}) = len(${b}) AND len(${items}) = 0, false))`;
  }
  return `${a} IS DISTINCT FROM ${b}`;
}

/** Structural equality for parsed JSON, with the same tolerance as the columns. */
function sameJson(a, b) {
  if (typeof a === 'number' && typeof b === 'number') {
    return a === b || Math.abs(a - b) <= TOLERANCE;
  }
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return a === b;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => Object.hasOwn(b, key) && sameJson(a[key], b[key]))
  );
}

function sameText(before, after) {
  try {
    return sameJson(JSON.parse(before), JSON.parse(after));
  } catch {
    return false;
  }
}

function catalogue(rows, tableOf) {
  const sides = SIDES.map(() => new Map());
  for (const row of rows) {
    const side = sides[SIDES.indexOf(row.database_name)];
    const name = row.schema_name === 'main' ? row.name : `${row.schema_name}.${row.name}`;
    side.set(name, tableOf(row));
  }
  return sides;
}

async function readSchema(query) {
  const list = SIDES.map(literal).join(', ');
  const tables = catalogue(
    await query(`SELECT database_name, schema_name, table_name AS name FROM duckdb_tables()
                 WHERE database_name IN (${list}) AND NOT internal`),
    (row) => ({ schema: row.schema_name, table: row.name, columns: new Map(), key: null }),
  );
  const views = catalogue(
    await query(`SELECT database_name, schema_name, view_name AS name FROM duckdb_views()
                 WHERE database_name IN (${list}) AND NOT internal`),
    () => true,
  );
  const find = (row) => {
    const name =
      row.schema_name === 'main' ? row.table_name : `${row.schema_name}.${row.table_name}`;
    return tables[SIDES.indexOf(row.database_name)].get(name);
  };
  for (const row of await query(`SELECT database_name, schema_name, table_name, column_name, data_type
      FROM duckdb_columns() WHERE database_name IN (${list}) ORDER BY column_index`)) {
    find(row)?.columns.set(row.column_name, row.data_type);
  }
  for (const row of await query(`SELECT database_name, schema_name, table_name, constraint_column_names
      FROM duckdb_constraints() WHERE database_name IN (${list}) AND constraint_type = 'PRIMARY KEY'`)) {
    const table = find(row);
    if (table) table.key = row.constraint_column_names;
  }
  return { tables, views };
}

const shown = (value) => {
  if (value === null) return 'NULL';
  const text = String(value);
  return text.length > 100 ? `${text.slice(0, 100)}...` : text;
};

async function compareRows(query, name, sides) {
  const [before, after] = sides;
  const from = sides.map((side, i) => `${SIDES[i]}.${ident(side.schema)}.${ident(side.table)}`);
  const [rowsBefore, rowsAfter] = await Promise.all(
    from.map(async (table) => Number((await query(`SELECT count(*) AS n FROM ${table}`))[0].n)),
  );
  const result = { rowsBefore, rowsAfter, added: 0, removed: 0, different: 0, lines: [] };

  const columns = [...before.columns.keys()].filter(
    (column) => after.columns.has(column) && !IGNORED[name]?.includes(column),
  );
  if (columns.length === 0) {
    result.note = 'no column in common, so only the row counts were compared';
    return result;
  }
  const typeOf = (column) => compareAs(before.columns.get(column), after.columns.get(column));

  const key = after.key ?? before.key ?? KEYS[name] ?? null;
  let unusable = null;
  if (!key) unusable = 'it has no key';
  else if (!key.every((column) => before.columns.has(column) && after.columns.has(column))) {
    unusable = `the key (${key.join(', ')}) is not on both sides`;
  }

  // Key values as they are matched: fractions rounded, changed types read as text.
  const keyExpressions = (key ?? []).map((column) => {
    const types = [before.columns.get(column), after.columns.get(column)];
    if (types.some((type) => FRACTION.test(type))) return `round(${ident(column)}::DOUBLE, 6)`;
    return types[0] === types[1] ? ident(column) : `${ident(column)}::VARCHAR`;
  });

  if (!unusable) {
    for (const table of from) {
      const group = keyExpressions.length ? `GROUP BY ${keyExpressions.join(', ')}` : '';
      const repeated = await query(
        `SELECT 1 AS n FROM ${table} ${group} HAVING count(*) > 1 LIMIT 1`,
      );
      if (repeated.length) {
        unusable = key.length
          ? `the key (${key.join(', ')}) is not unique`
          : 'it should hold one row and holds more';
        break;
      }
    }
  }

  if (unusable) {
    const whole = columns.map((column) => {
      const { kind, cast } = typeOf(column);
      const value = cast ? `${ident(column)}::${cast}` : ident(column);
      if (kind === 'number') return `round(${value}, 6)`;
      if (kind === 'list') return `list_transform(${value}, lambda v: round(v, 6))`;
      return value;
    });
    const only = async (one, other) =>
      Number(
        (
          await query(`SELECT count(*) AS n FROM (
            SELECT ${whole.join(', ')} FROM ${one} EXCEPT ALL SELECT ${whole.join(', ')} FROM ${other})`)
        )[0].n,
      );
    result.removed = await only(from[0], from[1]);
    result.added = await only(from[1], from[0]);
    result.note = `${unusable}, so whole rows were compared, numbers rounded to 6 decimals`;
    return result;
  }

  const types = columns.map(typeOf);
  const select = (table) => {
    const list = [
      'true AS here',
      ...keyExpressions.map((expression, i) => `${expression} AS k${i}`),
      ...columns.map((column, i) => {
        const { cast } = types[i];
        return `${ident(column)}${cast ? `::${cast}` : ''} AS c${i}`;
      }),
    ];
    return `(SELECT ${list.join(', ')} FROM ${table})`;
  };
  const keys = key.map((_, i) => `k${i}`);
  const on = keys.length
    ? keys.map((k) => `o.${k} IS NOT DISTINCT FROM n.${k}`).join(' AND ')
    : 'o.here = n.here';
  const flags = columns.map((_, i) => `d${i}`);

  await query(`CREATE OR REPLACE TEMP TABLE diff AS
    SELECT row_number() OVER () AS rn, * FROM (
      SELECT o.here IS NULL AS added, n.here IS NULL AS removed
        ${keys.map((k) => `, coalesce(o.${k}, n.${k}) AS ${k}`).join('')}
        ${columns.map((_, i) => `, o.c${i} AS o${i}, n.c${i} AS n${i}`).join('')}
        ${columns
          .map(
            (_, i) =>
              `, (o.here IS NOT NULL AND n.here IS NOT NULL AND ${differs(types[i].kind, `o.c${i}`, `n.c${i}`)}) AS d${i}`,
          )
          .join('')}
      FROM ${select(from[0])} o FULL OUTER JOIN ${select(from[1])} n ON ${on}
    ) WHERE added OR removed OR ${flags.join(' OR ')}`);

  // JSON written in another order or with float noise is still the same value.
  for (const [i, type] of types.entries()) {
    if (type.kind !== 'text') continue;
    const candidates = await query(`SELECT rn, o${i} AS old, n${i} AS new FROM diff
      WHERE d${i} AND regexp_matches(o${i}, '^\\s*[\\[{]') AND regexp_matches(n${i}, '^\\s*[\\[{]')`);
    const same = candidates.filter((row) => sameText(row.old, row.new)).map((row) => row.rn);
    for (let start = 0; start < same.length; start += 5000) {
      const batch = same.slice(start, start + 5000).join(', ');
      await query(`UPDATE diff SET d${i} = false WHERE rn IN (${batch})`);
    }
  }

  const [totals] = await query(`SELECT
    count(*) FILTER (WHERE added) AS added,
    count(*) FILTER (WHERE removed) AS removed,
    count(*) FILTER (WHERE ${flags.join(' OR ')}) AS different
    ${flags.map((flag) => `, count(*) FILTER (WHERE ${flag}) AS ${flag}`).join('')}
    FROM diff`);
  for (const count of ['added', 'removed', 'different']) result[count] = Number(totals[count]);

  const examples = (where, extra = '') =>
    query(`SELECT ${[...keys.map((k) => `${k}::VARCHAR AS ${k}`), extra].filter(Boolean).join(', ') || '1 AS one'}
      FROM diff WHERE ${where} ${keys.length ? `ORDER BY diff.${keys.join(', diff.')}` : ''} LIMIT ${EXAMPLES}`);
  const label = (row) =>
    key.length ? key.map((column, i) => `${column}=${shown(row[`k${i}`])}`).join(' ') : 'the row';

  for (const [i, column] of columns.entries()) {
    const count = Number(totals[`d${i}`]);
    if (!count) continue;
    result.lines.push(`column ${column}: ${count} differ`);
    for (const row of await examples(`d${i}`, `o${i}::VARCHAR AS old, n${i}::VARCHAR AS new`)) {
      result.lines.push(`  ${label(row)}: ${shown(row.old)} -> ${shown(row.new)}`);
    }
  }
  for (const side of ['added', 'removed']) {
    if (!result[side] || !key.length) continue;
    const found = await examples(side);
    result.lines.push(`${side}, for example: ${found.map(label).join('; ')}`);
  }
  return result;
}

async function compare(query, paths) {
  const { tables, views } = await readSchema(query);
  console.log(`before: ${paths[0]}`);
  console.log(`after:  ${paths[1]}`);
  console.log(
    'Compared tables and views by name, columns by name and type, and rows by key. ' +
      `Numbers that differ by at most ${TOLERANCE.toFixed(7)} are equal.\n`,
  );

  let changed = false;
  const report = (line) => {
    changed = true;
    console.log(line);
  };
  for (const [what, [before, after]] of [
    ['table', tables],
    ['view', views],
  ]) {
    for (const name of [...after.keys()].sort()) {
      if (!before.has(name)) report(`${what} added: ${name}`);
    }
    for (const name of [...before.keys()].sort()) {
      if (!after.has(name)) report(`${what} removed: ${name}`);
    }
  }

  const unchanged = [];
  const wholeRows = [];
  for (const name of [...tables[0].keys()].filter((table) => tables[1].has(table)).sort()) {
    const sides = [tables[0].get(name), tables[1].get(name)];
    const [before, after] = sides.map((side) => side.columns);
    const columnLines = [
      ...[...after.keys()]
        .filter((column) => !before.has(column))
        .map((column) => `column added: ${column} ${after.get(column)}`),
      ...[...before.keys()]
        .filter((column) => !after.has(column))
        .map((column) => `column removed: ${column} ${before.get(column)}`),
      ...[...before.keys()]
        .filter((column) => after.has(column) && after.get(column) !== before.get(column))
        .map((column) => `column type: ${column} ${before.get(column)} -> ${after.get(column)}`),
    ];
    const rows = await compareRows(query, name, sides);
    const { rowsBefore, rowsAfter, added, removed, different } = rows;
    if (!columnLines.length && rowsBefore === rowsAfter && !added && !removed && !different) {
      unchanged.push(name);
      if (rows.note) wholeRows.push(`  ${name}: ${rows.note}`);
      continue;
    }
    report(
      `${name}: rows ${rowsBefore} -> ${rowsAfter}; ` +
        `${added} added, ${removed} removed, ${different} different`,
    );
    for (const line of [rows.note, ...columnLines, ...rows.lines]) {
      if (line) console.log(`  ${line}`);
    }
  }

  if (tables.every((side) => side.get('meta')?.columns.has('built_at'))) {
    const [before, after] = await Promise.all(
      SIDES.map(async (side) => {
        const found = await query(`SELECT built_at::VARCHAR AS at FROM ${side}.main.meta`);
        return found.map((row) => shown(row.at)).join(', ');
      }),
    );
    console.log(`meta.built_at (not counted): ${before} -> ${after}`);
  }
  console.log(`Unchanged tables (${unchanged.length}): ${unchanged.join(', ') || 'none'}`);
  for (const line of wholeRows) console.log(line);
  console.log(changed ? '\nThe two files differ.' : '\nNo differences.');
  return changed ? 1 : 0;
}

async function main(args) {
  if (args.length !== 2) {
    console.error('usage: node scripts/compare-db.mjs <before.duckdb> <after.duckdb>');
    return 2;
  }
  const paths = args.map((path) => resolve(path));
  const missing = paths.find((path) => !existsSync(path) || !statSync(path).isFile());
  if (missing) {
    console.error(`compare-db: there is no file at ${missing}. Check the path and run again.`);
    return 2;
  }
  if (canonical(paths[0]) === canonical(paths[1])) {
    console.error('compare-db: both arguments are the same file. Give two different files.');
    return 2;
  }

  const require = createRequire(join(ROOT, 'data', 'pipeline', 'package.json'));
  const { DuckDBInstance } = require('@duckdb/node-api');
  const instance = await DuckDBInstance.create(':memory:');
  const connection = await instance.connect();
  const query = async (sql) => (await connection.runAndReadAll(sql)).getRowObjectsJson();
  try {
    for (const [i, path] of paths.entries()) {
      await query(`ATTACH ${literal(path)} AS ${SIDES[i]} (TYPE duckdb, READ_ONLY)`);
    }
    return await compare(query, paths);
  } finally {
    connection.closeSync();
    instance.closeSync();
  }
}

// exitCode rather than process.exit: exiting while DuckDB is closing can crash on Windows.
try {
  process.exitCode = await main(process.argv.slice(2));
} catch (error) {
  console.error(`compare-db: could not compare. ${error.message}`);
  process.exitCode = 2;
}
