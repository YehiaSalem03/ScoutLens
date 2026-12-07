import { describe, expect, it } from 'vitest';
import { TUNABLES, listTunables } from './tunables';

describe('tunables', () => {
  it('registers at least one entry (guards against the walker finding nothing)', () => {
    expect(listTunables().length).toBeGreaterThan(5);
  });

  it('gives every threshold a non-empty provenance', () => {
    const missing = listTunables().filter((t) => t.provenance.trim().length < 10);
    expect(missing.map((t) => t.path)).toEqual([]);
  });

  it('fails the check for an entry with an empty provenance', () => {
    const bad = { thing: { value: 3, provenance: '' } };
    const flat = listTunables(bad);
    expect(flat).toEqual([{ path: 'thing', provenance: '' }]);
    expect(flat.filter((t) => t.provenance.trim().length < 10)).toHaveLength(1);
  });

  it('keeps the window presets at the specified sizes', () => {
    expect(TUNABLES.windows.last5Matches.value).toBe(5);
    expect(TUNABLES.windows.last10Matches.value).toBe(10);
  });
});
