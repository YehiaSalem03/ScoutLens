/**
 * The stores validate with `zod/mini`, which ships no error text of its own. These compare what an
 * import says with what full zod says for the same rule.
 */
import { describe, expect, it, vi } from 'vitest';
import type * as zod from 'zod';
import {
  EMPTY_SHORTLIST,
  MAX_NOTES_CHARS,
  SHORTLIST_COLUMNS,
  parseShortlistImport,
} from './shortlist-schema';

// The shared package's index loads full zod, which would set the locale and hide a missing one.
vi.mock('@scoutlens/shared', () =>
  vi.importActual('../../../../packages/shared/src/metrics-catalog.ts'),
);

const entry = {
  player_id: 7,
  comp_season: '2/27',
  name: 'Alex Example',
  team_name: null,
  position_group: null,
  minutes: 900,
  column: 'watching',
  notes: '',
  tags: [],
  added_at: '2026-01-01',
  rating: null,
};

function errorsFor(change: Record<string, unknown>): string[] {
  const file = { ...EMPTY_SHORTLIST, entries: [{ ...entry, ...change }] };
  const result = parseShortlistImport(JSON.stringify(file));
  return result.ok ? [] : result.errors;
}

type Full = typeof zod.z;

const CASES: [string, string, unknown, (z: Full) => zod.ZodType][] = [
  ['a wrong type', 'player_id', 'seven', (z) => z.number().int().positive()],
  ['a long string', 'name', 'x'.repeat(121), (z) => z.string().min(1).max(120)],
  ['long notes', 'notes', 'x'.repeat(MAX_NOTES_CHARS + 1), (z) => z.string().max(MAX_NOTES_CHARS)],
  ['a big number', 'rating', 9, (z) => z.number().int().min(1).max(5).nullable()],
  ['a fraction', 'player_id', 1.5, (z) => z.number().int().positive()],
  ['a negative id', 'player_id', -1, (z) => z.number().int().positive()],
  ['negative minutes', 'minutes', -1, (z) => z.number().min(0)],
  ['an unknown choice', 'column', 'benched', (z) => z.enum(SHORTLIST_COLUMNS)],
  ['too many items', 'tags', Array(11).fill('a'), (z) => z.array(z.string()).max(10)],
];

describe('import error lines', () => {
  it.each(CASES)('reads as full zod does for %s', async (_, field, value, schema) => {
    const said = errorsFor({ [field]: value });
    const { z } = await import('zod');
    const issues = schema(z).safeParse(value).error?.issues ?? [];
    expect(issues.length).toBeGreaterThan(0);
    expect(said).toEqual(issues.map((i) => `entries.0.${field}: ${i.message}`));
  });

  it('reads the same for a bad literal', () => {
    const result = parseShortlistImport(JSON.stringify({ entries: [], dispositions: [] }));
    expect(result.ok ? [] : result.errors).toEqual([
      'version: Invalid input: expected 2',
      'shadow: Invalid input: expected object, received undefined',
    ]);
  });
});
