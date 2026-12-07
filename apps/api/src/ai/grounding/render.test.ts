import { describe, expect, it } from 'vitest';
import { Corpus } from './corpus';
import { FactRegistry } from './facts';
import { UnknownFactError, render, renderGrounded } from './render';

const evidence = { cardRef: 'c', field: 'f' };

function setup() {
  const reg = new FactRegistry();
  const xg = reg.register({ kind: 'number', value: 0.4567, display: '0.46', evidence });
  const who = reg.register({
    kind: 'player',
    value: 'Jamie Vardy',
    display: 'Jamie Vardy',
    evidence,
  });
  return { reg, xg, who };
}

describe('render', () => {
  it('substitutes placeholders with their display text', () => {
    const { reg, xg, who } = setup();
    expect(render(`{${who.id}} averaged {${xg.id}} xG per game.`, reg)).toBe(
      'Jamie Vardy averaged 0.46 xG per game.',
    );
  });

  it('substitutes a repeated placeholder everywhere', () => {
    const { reg, xg } = setup();
    expect(render(`{${xg.id}} then {${xg.id}}`, reg)).toBe('0.46 then 0.46');
  });

  it('throws on an unknown id rather than leaking the raw placeholder', () => {
    const { reg } = setup();
    expect(() => render('{f99}', reg)).toThrow(UnknownFactError);
  });
});

describe('renderGrounded: second-gate Corpus check', () => {
  it('passes when the rendered figure is supported by the evidence shown', () => {
    const { reg, xg } = setup();
    const res = renderGrounded(
      `Scored {${xg.id}} per game.`,
      reg,
      Corpus.of({ xg_per_game: 0.4567 }),
    );
    expect(res).toEqual({ ok: true, text: 'Scored 0.46 per game.', introduced: [] });
  });

  it('rejects a display the source payload does not support', () => {
    const reg = new FactRegistry();
    const bad = reg.register({ kind: 'number', value: 0.4567, display: '37.2', evidence });
    const res = renderGrounded(
      `Scored {${bad.id}} per game.`,
      reg,
      Corpus.of({ xg_per_game: 0.4567 }),
    );
    expect(res.ok).toBe(false);
    expect(res.introduced).toContain('37.2');
  });

  it('rejects arithmetic that sneaks in through a display (a derived ratio)', () => {
    const reg = new FactRegistry();
    const ratio = reg.register({ kind: 'number', value: 28.7, display: '28.7', evidence });
    const res = renderGrounded(
      `{${ratio.id}}% on target.`,
      reg,
      Corpus.of({ shots: 129, on_target: 37 }),
    );
    expect(res.ok).toBe(false);
  });
});
