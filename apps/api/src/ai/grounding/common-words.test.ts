import { describe, expect, it } from 'vitest';
import { findForm, foldedName, nameForms, plainText } from './common-words';

const young = nameForms('Ashley Young', [], true);
const found = (text: string) => young.some((f) => findForm(plainText(text), f).length > 0);

describe('common-word surnames', () => {
  it('reads the word as a word unless it is capitalised mid-sentence', () => {
    expect(found('The young strikers are raw.')).toBe(false);
    expect(found('Young strikers are raw.')).toBe(false);
    expect(found('Watch: Young players fade.')).toBe(false);
    expect(found('He crosses better than Young does.')).toBe(true);
  });

  it('always reads a full name', () => {
    expect(found('Ashley Young is wide.')).toBe(true);
    expect(found('ashley young is wide')).toBe(true);
  });

  it('folds accents and doubled apostrophes without moving the text', () => {
    expect(foldedName("N''Golo Kanté")).toBe("n'golo kante");
    expect(plainText('Özil’s pass')).toBe("Ozil's pass");
  });
});
