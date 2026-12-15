import { describe, expect, it } from 'vitest';
import { buildXi, modalShape, mostUsedFormation } from './xi';

const XI_442 = [
  'Goalkeeper',
  'Right Back',
  'Right Center Back',
  'Left Center Back',
  'Left Back',
  'Right Midfield',
  'Right Center Midfield',
  'Left Center Midfield',
  'Left Midfield',
  'Right Center Forward',
  'Left Center Forward',
];

const spell = (player_id: number, position: string, minutes: number) => ({
  player_id,
  position,
  minutes,
});

describe('mostUsedFormation', () => {
  it('counts matches per formation and breaks a tie on the lower string', () => {
    const rows = [
      { match_id: 1, formation: '442' },
      { match_id: 2, formation: '4231' },
      { match_id: 3, formation: '442' },
      { match_id: 4, formation: '4231' },
      { match_id: 5, formation: '451' },
    ];
    expect(mostUsedFormation(rows)).toEqual({ formation: '4231', used: 2 });
    expect(mostUsedFormation([])).toBeNull();
  });
});

describe('modalShape', () => {
  const starters = (match: number, positions: string[]) =>
    positions.map((start_position) => ({ match_id: match, start_position }));

  it('takes the most common full eleven among the formation matches only', () => {
    const swapped = [...XI_442.slice(0, 10), 'Center Forward'];
    const rows = [
      ...starters(1, XI_442),
      ...starters(2, XI_442),
      ...starters(3, swapped),
      ...starters(4, swapped),
      ...starters(4, ['Center Forward']),
    ];
    expect(modalShape(rows, new Set([1, 2, 3]))).toEqual([...XI_442].sort());
  });

  it('ignores matches without eleven known positions, and returns null when none is left', () => {
    expect(modalShape(starters(1, XI_442.slice(0, 10)), new Set([1]))).toBeNull();
    expect(
      modalShape(starters(1, [...XI_442.slice(0, 10), 'Substitute']), new Set([1])),
    ).toBeNull();
  });
});

describe('buildXi', () => {
  const squad = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);

  it('puts each player on his own side: right midfield on the right, left on the left', () => {
    const xi = buildXi('442', 30, 38, XI_442, squad, [
      spell(1, 'Right Midfield', 2690),
      spell(2, 'Left Midfield', 2287),
      spell(3, 'Left Back', 2800),
      spell(4, 'Right Back', 2700),
    ]);
    const at = (p: string) => xi.slots.find((s) => s.position === p);
    expect(at('Right Midfield')).toMatchObject({ player_id: 1, fallback: false });
    expect(at('Left Midfield')).toMatchObject({ player_id: 2, fallback: false });
    expect(at('Left Back')?.player_id).toBe(3);
    expect(at('Right Back')?.player_id).toBe(4);
    expect((at('Right Midfield')?.x ?? 0) > (at('Left Midfield')?.x ?? 100)).toBe(true);
  });

  it('never uses a player twice: the bigger claim wins and the other slot falls back', () => {
    const xi = buildXi('442', 1, 1, XI_442, squad, [
      spell(1, 'Right Center Forward', 2000),
      spell(1, 'Left Center Forward', 500),
      spell(2, 'Left Center Forward', 400),
    ]);
    const at = (p: string) => xi.slots.find((s) => s.position === p);
    expect(at('Right Center Forward')?.player_id).toBe(1);
    expect(at('Left Center Forward')).toMatchObject({ player_id: 2, fallback: false });
    const ids = xi.slots.map((s) => s.player_id).filter((id) => id !== null);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('falls back to the same side and group before any other player of the group', () => {
    const xi = buildXi('442', 1, 1, XI_442, squad, [
      spell(1, 'Right Wing', 900),
      spell(2, 'Left Wing', 100),
    ]);
    const at = (p: string) => xi.slots.find((s) => s.position === p);
    expect(at('Right Midfield')).toMatchObject({ player_id: 1, fallback: true });
    expect(at('Left Midfield')).toMatchObject({ player_id: 2, fallback: true });
  });

  it('uses the same group on the other side when the side has nobody, and leaves a hopeless slot empty', () => {
    const xi = buildXi('442', 1, 1, XI_442, squad, [spell(1, 'Right Wing', 900)]);
    const mids = xi.slots.filter(
      (s) => s.position.endsWith('Midfield') && !s.position.includes('Center'),
    );
    expect(mids.filter((s) => s.player_id === 1)).toHaveLength(1);
    expect(xi.slots.find((s) => s.position === 'Goalkeeper')?.player_id).toBeNull();
  });

  it('skips players outside the squad and spreads a position named twice', () => {
    const shape = [...XI_442.slice(0, 9), 'Center Forward', 'Center Forward'];
    const xi = buildXi('442', 1, 1, shape, new Set([1]), [
      spell(99, 'Center Forward', 3000),
      spell(1, 'Center Forward', 10),
    ]);
    const forwards = xi.slots.filter((s) => s.position === 'Center Forward');
    expect(forwards.map((s) => s.player_id).sort()).toEqual([1, null]);
    expect(new Set(forwards.map((s) => s.x)).size).toBe(2);
    expect(xi.slots.map((s) => s.slot_id)).toContain('ST2');
  });

  it('names slots by group and left-to-right rank, back line first', () => {
    const xi = buildXi('442', 1, 1, XI_442, squad, []);
    expect(xi.slots[0]?.position).toBe('Goalkeeper');
    expect(xi.slots.find((s) => s.position === 'Left Back')?.slot_id).toBe('FB1');
    expect(xi.slots.find((s) => s.position === 'Right Back')?.slot_id).toBe('FB2');
    expect(xi.slots.find((s) => s.position === 'Left Center Back')?.slot_id).toBe('CB1');
    expect(new Set(xi.slots.map((s) => s.slot_id)).size).toBe(11);
  });
});
