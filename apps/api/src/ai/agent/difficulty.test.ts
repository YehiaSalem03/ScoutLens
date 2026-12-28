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
    'Compare Harry Kane and Romelu Lukaku. Who is the better striker and why?',
    'Where are Leicester City weakest?',
    'Give me a proper scouting report on Jamie Vardy',
    'Why did Leicester win the league?',
    "Is Riyad Mahrez's finishing sustainable?",
    'Is there anyone better?',
    'I need a full-back under 25 who can cross and also defend',
  ])('rates "%s" medium, whatever the model says', (question) => {
    for (const reply of ['DONE EASY', 'DONE MEDIUM', 'DONE HARD', 'DONE', ''])
      expect(difficultyOf(question, reply, 1)).toBe('medium');
  });

  it.each([
    'Should we sign him?',
    "Leicester are losing N'Golo Kanté. Who could replace him?",
    'We play Arsenal next week. How should we set up against them?',
    'How do we beat Arsenal?',
    'Who is the most underrated player in the league?',
  ])('always rates "%s" hard', (question) => {
    expect(difficultyOf(question, 'DONE EASY', 1)).toBe('hard');
    expect(difficultyOf(question, '', 0)).toBe('hard');
  });

  it('counts anything unclear as medium', () => {
    const question = 'What does a false nine do, and who plays like one in this league?';
    for (const reply of ['DONE', 'DONE HARD', '', 'That was easy.'])
      expect(difficultyOf(question, reply, 1)).toBe('medium');
    expect(difficultyOf(question, 'DONE EASY', 0)).toBe('medium');
  });

  it('never moves a question up to hard for its many lookups', () => {
    expect(difficultyOf('How old are they?', 'DONE EASY', 3)).toBe('medium');
    expect(difficultyOf('How are they playing?', 'DONE MEDIUM', 6)).toBe('medium');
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
