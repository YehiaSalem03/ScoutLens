import { placeholderIds } from '@scoutlens/shared';
import { describe, expect, it } from 'vitest';
import type { ToolEntity } from '../agent/agent-state';
import { figure } from '../agent/data/figures';
import { salvage, toBlocks } from './answer-blocks';
import { annotate } from './cites';
import { FactRegistry } from './facts';
import type { KnownName } from './validator';

const entities: ToolEntity[] = [
  { kind: 'player', id: 1, name: 'Álan Testman' },
  { kind: 'player', id: 2, name: 'Boris Young' },
  { kind: 'team', id: 9, name: 'Testford' },
];
const names: KnownName[] = [
  { name: 'Álan Testman', kind: 'player' },
  { name: 'Boris Young', kind: 'player' },
  { name: 'Carl Otherman', kind: 'player' },
  { name: 'Testford', kind: 'team' },
];

/** Every player and figure here is made up: f1 goals, f2 its percentile, f3 passing, f4 its. */
function registry(): FactRegistry {
  const out = new FactRegistry();
  annotate(
    {
      data: {
        goals: figure(0.512, 'goals per 90', 'per 90', { percentile: 91 }),
        passing: figure(62.74, 'pass completion', '%', { percentile: 12 }),
      },
    },
    out,
  );
  return out;
}

/** Puts each placeholder's display back, as the panel does. */
const rendered = (template: string, facts: FactRegistry): string =>
  template.replace(/\{(f\d+)\}/g, (_m, id: string) => facts.get(id)!.display);

describe('toBlocks', () => {
  it('keeps the figures as written and drops the citations', () => {
    const facts = registry();
    const blocks = toBlocks(
      '**Testman is the pick.**\n- **Goals:** Alan Testman scores 0.5 [f1] per 90 (91st percentile [f2], elite) for Testford.\n- Watch: passing at 62.74% [f3][f4].\nNext: Is Boris Young better?',
      facts,
      entities,
    );
    expect(blocks.map((b) => b.type)).toEqual(['verdict', 'point', 'caution', 'next']);
    expect(blocks.map((b) => rendered(b.template, facts))).toEqual([
      'Testman is the pick.',
      'Goals: Alan Testman scores 0.5 per 90 (91st percentile, elite) for Testford.',
      'Watch: passing at 62.74%.',
      'Is Boris Young better?',
    ]);
    const used = placeholderIds(blocks[1]!.template).map((id) => facts.get(id)!);
    expect(used.map((f) => [f.kind, f.display, f.entityId])).toEqual([
      ['player', 'Alan Testman', '1'],
      ['number', '0.5', undefined],
      ['number', '91', undefined],
      ['team', 'Testford', '9'],
    ]);
    expect(used[1]).toMatchObject({ value: 0.512, band: 'excellent' });
    expect(blocks[1]!.template).toContain('{' + used[2]!.id + '}st percentile');
    expect(facts.get(placeholderIds(blocks[0]!.template)[0]!)).toMatchObject({
      kind: 'player',
      display: 'Testman',
      entityId: '1',
    });
  });

  it('does not read an ordinary word as a player', () => {
    const [block] = toBlocks('Young strikers are raw.', registry(), entities);
    expect(block!.template).toBe('Young strikers are raw.');
  });
});

describe('salvage', () => {
  const run = (answer: string) => salvage(answer, registry(), entities, names, 'Who?');
  const good = '- He scores 0.51 [f1] per 90.';

  it('keeps a clean answer', () => {
    expect(run(`**Testman.**\n${good}`)).toBe(`**Testman.**\n${good}`);
  });

  it('drops only the failing lines, the follow-up included', () => {
    expect(
      run(`**Testman.**\n${good}\n- He scores 9 per 90.\nNext: What about Carl Otherman?`),
    ).toBe(`**Testman.**\n${good}`);
  });

  it('refuses when the verdict fails', () => {
    expect(run(`**Carl Otherman.**\n${good}`)).toBeNull();
  });

  it('refuses when no point is left', () => {
    expect(run('**Testman.**\n- He scores 9 per 90.')).toBeNull();
  });

  it('refuses a verdict whose only support was dropped', () => {
    expect(
      run('**Testman is elite.**\n- He scores 0.51 [f1] per 90 and 7 more.\n- A point.'),
    ).toBeNull();
  });
});
