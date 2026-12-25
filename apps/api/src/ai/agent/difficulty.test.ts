import { describe, expect, it } from 'vitest';
import { difficultyOf, dodges } from './difficulty';

describe('difficultyOf', () => {
  it.each([
    'Who are the best strikers by goals per 90?',
    'What formation do Leicester usually play?',
    'How old are they?',
  ])('takes the looking-up model at its word for "%s"', (question) => {
    expect(difficultyOf(question, 'DONE EASY', 1)).toBe('easy');
    expect(difficultyOf(question, '**Done: easy.**', 2)).toBe('easy');
    expect(difficultyOf(question, 'DONE MEDIUM', 1)).toBe('medium');
  });

  it.each([
    'Explain this card',
    'Compare the top two',
    'Harry Kane vs Romelu Lukaku',
    'Where are Leicester City weakest?',
    'Give me a proper scouting report on Jamie Vardy',
  ])('rates "%s" medium at least', (question) => {
    expect(difficultyOf(question, 'DONE EASY', 1)).toBe('medium');
    expect(difficultyOf(question, 'DONE MEDIUM', 1)).toBe('medium');
  });

  it.each([
    'Why?',
    'Compare Kane and Lukaku. Who is the better striker?',
    'Is there anyone better?',
    'Should we sign him?',
    'Who could replace him?',
    'I need a full-back under 25 who can cross',
  ])('always rates "%s" hard', (question) => {
    expect(difficultyOf(question, 'DONE EASY', 1)).toBe('hard');
    expect(difficultyOf(question, 'DONE MEDIUM', 1)).toBe('hard');
  });

  it('counts anything unclear as hard', () => {
    const question = 'How old are they?';
    for (const reply of ['DONE', 'DONE HARD', '', 'That was easy.'])
      expect(difficultyOf(question, reply, 1)).toBe('hard');
    expect(difficultyOf(question, 'DONE EASY', 0)).toBe('hard');
  });

  it('moves a question that took many lookups up a level', () => {
    expect(difficultyOf('How old are they?', 'DONE EASY', 3)).toBe('medium');
    expect(difficultyOf('How are they playing?', 'DONE MEDIUM', 3)).toBe('hard');
  });
});

describe('dodges', () => {
  it('finds an opinion that was asked for and not given', () => {
    const question = 'Who is the most underrated player in the league?';
    for (const line of [
      '**The most underrated player cannot be determined from these figures.**',
      '**The evidence does not contain ratings of reputation.**',
    ])
      expect(dodges(question, line)).toBe(true);
    expect(dodges(question, '**Riyad Mahrez is the most underrated player.**')).toBe(false);
    expect(dodges('How tall is he?', '**The data cannot say.**')).toBe(false);
  });
});
