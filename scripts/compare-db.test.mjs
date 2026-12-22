import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('compare-db.mjs', import.meta.url));
const require = createRequire(new URL('../data/pipeline/package.json', import.meta.url));
const { DuckDBInstance } = require('@duckdb/node-api');

const base = mkdtempSync(join(tmpdir(), 'compare-db-'));
after(() => rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));

let made = 0;
async function database(sql) {
  const path = join(base, `${++made}.duckdb`);
  const instance = await DuckDBInstance.create(path);
  const connection = await instance.connect();
  for (const statement of sql) await connection.run(statement);
  connection.closeSync();
  instance.closeSync();
  return path;
}

const run = (...args) =>
  new Promise((done) => {
    execFile(process.execPath, [SCRIPT, ...args], (error, stdout, stderr) =>
      done({ code: error?.code ?? 0, stdout, stderr }),
    );
  });

async function compare(before, then) {
  return run(await database(before), await database(then));
}

const SCHEMA = [
  'CREATE TABLE players (player_id INT PRIMARY KEY, name TEXT, score DOUBLE)',
  "INSERT INTO players VALUES (1, 'a', 0.0078125), (2, 'b', 'nan'), (3, NULL, NULL)",
  'CREATE TABLE heatmap_bins (comp_season TEXT, player_id INT, bx INT, "by" INT, touches INT)',
  "INSERT INTO heatmap_bins VALUES ('x', 1, 0, 0, 4), ('x', NULL, 0, 1, 5)",
  'CREATE TABLE match_state_timeline (match_id INT, team_id INT, start_s DOUBLE, diff INT)',
  'INSERT INTO match_state_timeline VALUES (1, 1, 0.1, 0)',
  'CREATE TABLE player_vector (comp_season TEXT, player_id INT, z DOUBLE[])',
  "INSERT INTO player_vector VALUES ('x', 1, [1.0, 0.0078125, NULL]), ('x', 2, NULL)",
  'CREATE TABLE meta (built_at TIMESTAMP, coverage JSON)',
  `INSERT INTO meta VALUES ('2026-01-01 00:00:00', '{"a": 0.0078125, "b": [1, 2]}')`,
  'CREATE VIEW names AS SELECT name FROM players',
];

describe('compare-db.mjs', { concurrency: true, timeout: 28_000 }, () => {
  test('identical files are the same and neither is written', async () => {
    const before = await database(SCHEMA);
    const then = await database(SCHEMA);
    const bytes = [before, then].map((path) => readFileSync(path));
    const result = await run(before, then);
    assert.equal(result.code, 0, result.stdout + result.stderr);
    assert.match(
      result.stdout,
      /Unchanged tables \(5\): heatmap_bins, match_state_timeline, meta, player_vector, players/,
    );
    assert.deepEqual(
      [before, then].map((path) => readFileSync(path)),
      bytes,
    );
  });

  test('float noise, JSON order, row order and built_at are not differences', async () => {
    const result = await compare(SCHEMA, [
      ...SCHEMA,
      'UPDATE players SET score = score - 1e-14 WHERE player_id = 1',
      'UPDATE match_state_timeline SET start_s = start_s + 1e-14',
      'UPDATE player_vector SET z = [1.0 + 1e-14, 0.0078125 - 1e-14, NULL] WHERE player_id = 1',
      `UPDATE meta SET built_at = '2026-02-02 00:00:00', coverage = '{"b":[1,2],"a":0.00781249999999}'`,
    ]);
    assert.equal(result.code, 0, result.stdout + result.stderr);
    assert.match(result.stdout, /built_at \(not counted\): 2026-01-01 00:00:00 -> 2026-02-02/);
  });

  test('names the columns, keys and values that changed', async () => {
    const result = await compare(SCHEMA, [
      ...SCHEMA,
      'UPDATE players SET score = score + 1e-5 WHERE player_id = 1',
      "UPDATE players SET name = 'c' WHERE player_id = 3",
      'UPDATE heatmap_bins SET touches = 6 WHERE player_id IS NULL',
      'UPDATE player_vector SET z = [1.0, 0.0078125] WHERE player_id = 1',
      `UPDATE meta SET coverage = '{"a": 0.5, "b": [1, 2]}'`,
    ]);
    assert.equal(result.code, 1, result.stdout + result.stderr);
    assert.match(result.stdout, /players: rows 3 -> 3; 0 added, 0 removed, 2 different/);
    assert.match(result.stdout, /column score: 1 differ\s+player_id=1: 0\.0078125 -> 0\.0078225/);
    assert.match(result.stdout, /column name: 1 differ\s+player_id=3: NULL -> c/);
    assert.match(result.stdout, /column touches: 1 differ\s+.*player_id=NULL bx=0 by=1: 5 -> 6/);
    assert.match(result.stdout, /player_vector: rows 2 -> 2; 0 added, 0 removed, 1 different/);
    assert.match(result.stdout, /meta: rows 1 -> 1; 0 added, 0 removed, 1 different/);
    assert.match(result.stdout, /Unchanged tables \(1\): match_state_timeline/);
  });

  test('counts added and removed rows', async () => {
    const result = await compare(SCHEMA, [
      ...SCHEMA,
      'DELETE FROM players WHERE player_id = 2',
      "INSERT INTO players VALUES (4, 'd', 1), (5, 'e', 1)",
    ]);
    assert.equal(result.code, 1, result.stderr);
    assert.match(result.stdout, /players: rows 3 -> 4; 2 added, 1 removed, 0 different/);
    assert.match(result.stdout, /added, for example: player_id=4; player_id=5/);
    assert.match(result.stdout, /removed, for example: player_id=2/);
  });

  test('reports tables, views, columns and types that changed', async () => {
    const result = await compare(SCHEMA, [
      ...SCHEMA,
      'DROP VIEW names',
      'DROP TABLE match_state_timeline',
      'CREATE TABLE extra (x INT)',
      'CREATE VIEW other AS SELECT 1 AS one',
      'ALTER TABLE heatmap_bins ADD COLUMN note TEXT',
      'ALTER TABLE heatmap_bins DROP COLUMN comp_season',
      'ALTER TABLE heatmap_bins ALTER touches TYPE DOUBLE',
    ]);
    assert.equal(result.code, 1, result.stderr);
    for (const line of [
      'table added: extra',
      'table removed: match_state_timeline',
      'view added: other',
      'view removed: names',
      'column added: note VARCHAR',
      'column removed: comp_season VARCHAR',
      'column type: touches INTEGER -> DOUBLE',
      'the key (comp_season, player_id, bx, by) is not on both sides',
    ]) {
      assert.ok(result.stdout.includes(line), `${line}\n${result.stdout}`);
    }
  });

  test('compares whole rows when a key repeats', async () => {
    const table = [
      'CREATE TABLE action_value (event_id INT, vaep DOUBLE)',
      'INSERT INTO action_value VALUES (1, 0.5), (1, 0.5), (2, 0.25)',
    ];
    const same = await compare(table, [...table, 'UPDATE action_value SET vaep = vaep + 1e-14']);
    assert.equal(same.code, 0, same.stdout + same.stderr);
    assert.match(same.stdout, /action_value: the key \(event_id\) is not unique/);

    const result = await compare(table, [
      table[0],
      'INSERT INTO action_value VALUES (1, 0.5), (2, 0.25), (2, 0.25)',
    ]);
    assert.equal(result.code, 1, result.stderr);
    assert.match(result.stdout, /rows 3 -> 3; 1 added, 1 removed/);
    assert.match(result.stdout, /the key \(event_id\) is not unique, so whole rows were compared/);
  });

  test('exits 2 when it cannot compare', async () => {
    const good = await database(SCHEMA);
    const junk = join(base, 'junk.duckdb');
    writeFileSync(junk, 'not a database');
    assert.equal((await run(good)).code, 2);
    const missing = await run(good, join(base, 'none.duckdb'));
    assert.equal(missing.code, 2);
    assert.match(missing.stderr, /there is no file at/);
    assert.equal((await run(good, junk)).code, 2);
    assert.equal((await run(good, good)).code, 2);
  });
});
