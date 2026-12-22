/**
 * The case study's words. Kept apart from lib/strings.ts, which every route downloads: only the
 * case study page, its band on Home and its preview image import this file.
 *
 * Design position: no result, count or date is written here. Each sentence that states one is a
 * function of the values, and every verdict and player label has its own words.
 */

const NUMBERS = ['none', 'one', 'two', 'three'] as const;
/** Small counts as words, larger ones as figures. */
const word = (n: number): string => NUMBERS[n] ?? String(n);
const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** "A", "A and B", "A, B and C". */
export const listNames = (names: readonly string[]): string =>
  names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

/** Why a shortlist that failed did so; see `shortAnswer` in components/case-study/story.ts. */
const REASONS = {
  goals_assists_level: 'Goals plus assists did as well',
  goals_assists_better: 'Goals plus assists did better',
  most_minutes_level: 'Counting minutes did as well',
  most_minutes_better: 'Counting minutes did better',
  random: 'Picking at random could have done as well',
} as const;

export const caseStudyStrings = {
  title: 'Would ScoutLens have found them?',
  navLabel: 'Case study',
  question: (date: string, before: number, after: number) =>
    `It is ${date}. ${before} matches are played, ${after} are not. Pick the players who will do best from here.`,
  shortAnswer: {
    yes: (found: readonly string[]) =>
      `Yes. The shortlist passed, and ScoutLens had ${listNames(found)}.`,
    partly: (found: readonly string[], missed: readonly string[]) =>
      `Partly. The shortlist passed, and ScoutLens had ${listNames(found)} but missed ${listNames(missed)}.`,
    not_these_three: (missed: readonly string[]) =>
      `No, not these three. The shortlist passed, but ScoutLens missed ${listNames(missed)}.`,
    no: (
      reason: keyof typeof REASONS,
      found: readonly string[],
      missed: readonly string[],
    ): string =>
      missed.length > 0
        ? `No. ${REASONS[reason]}, and ScoutLens missed ${listNames(missed)}.`
        : `No. ${REASONS[reason]}, so having ${listNames(found)} could be luck.`,
  },
  stamps: {
    found_held_up: 'Found, and it held up',
    found_not_held_up: 'Found, but it did not hold up',
    missed: 'Missed',
    not_found_not_contradicted: 'Not picked, not proven wrong',
  },
  /** The sentence the reveal ends on. `picked` counts those above the line that ScoutLens had. */
  closing: (total: number, above: number, picked: number): string => {
    if (above === 0) return `None of the ${word(total)} finished above the line.`;
    const first = `${above === total ? 'All' : `${capital(word(above))} of the`} ${word(total)} finished above the line.`;
    if (above === 1) return `${first} ScoutLens ${picked ? 'had' : 'had not'} picked that one.`;
    return `${first} ScoutLens had picked ${picked === above ? 'all' : word(picked)} of them.`;
  },
  links: {
    rules: 'The rules, written first',
    writeup: 'The full write-up',
    frozenBuild: 'Notes on the frozen build',
    scoring: 'The scoring code',
    leakTest: 'The leak test',
  },
  empty: 'The case study has not been scored in this database',
} as const;
