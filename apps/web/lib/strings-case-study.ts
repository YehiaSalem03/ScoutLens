/**
 * The case study's words. Kept apart from lib/strings.ts, which every route downloads: only the
 * case study page, its band on Home and its preview image import this file.
 *
 * Design position: no result, count or date is written here. Each sentence that states one is a
 * function of the values, and every verdict and player label has its own words.
 */
import type { ShortAnswer } from '@/components/case-study/story';

const NUMBERS = ['none', 'one', 'two', 'three'] as const;
/** Small counts as words, larger ones as figures. */
const word = (n: number): string => NUMBERS[n] ?? String(n);
const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

const matches = (n: number): string => `${n} ${n === 1 ? 'match' : 'matches'}`;
const matchesAre = (n: number): string => `${matches(n)} ${n === 1 ? 'is' : 'are'}`;

/** "A", "A and B", "A, B and C". */
export const listNames = (names: readonly string[]): string =>
  names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

/** 1st, 2nd, 3rd, 4th, 11th, 21st. */
export const ordinal = (n: number): string => {
  const tail = n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
  return `${n}${tail}`;
};
/** A figure with a decimal only when it has one, so a rounded value cannot cross the hit line. */
const exact = (n: number): string => String(Math.round(n * 10) / 10);
const percent = (share: number): string => `${Math.round(share * 100)}%`;

/** A position as the plural its pool is counted in. */
const POOLS = {
  GK: 'goalkeepers',
  CB: 'centre-backs',
  FB: 'full-backs',
  DM_CM: 'midfielders',
  AM_W: 'attacking midfielders and wingers',
  ST: 'strikers',
} as const;

const RULES = {
  scoutlens: 'ScoutLens',
  goals_assists: 'Goals plus assists',
  most_minutes: 'Most minutes',
  random: 'Random',
  first_half_vaep: 'First-half VAEP (for reference)',
} as const;
/** The same lists named inside a sentence. */
const RULES_INLINE = {
  scoutlens: 'ScoutLens',
  goals_assists: 'goals plus assists',
  most_minutes: 'most minutes',
  random: 'random picks',
  first_half_vaep: 'first-half VAEP',
} as const;
type Position = keyof typeof POOLS;

const CHECKS = {
  main: 'Main test',
  eligible_900: 'Only players with 900 or more minutes',
  top_3: 'Top three in each position',
  hit_line_75: 'Stricter hit line, 75th percentile',
  hit_line_50: 'Looser hit line, 50th percentile',
  without_barely_played: 'Leaving out those who barely played',
} as const;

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
    `It is ${date}. ${matchesAre(before)} played, ${after} ${after === 1 ? 'is' : 'are'} not. Pick the players who will do best from here.`,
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
  emptyBody: 'This page shows results once the case study has been run on the data.',
  emptyHow: 'How it works',
  errorTitle: 'The case study could not be loaded',
  errorBody: 'The results did not arrive. Try again in a moment.',
  attribution: 'Data: StatsBomb Open Data.',
  description:
    'A scouting tool frozen at the halfway point of a season, then scored on the half it had not seen, misses included.',

  /** The band on Home. */
  band: {
    open: 'Read the case study',
    previewAlt: 'The finished board of the case study, with its question and answer',
    board: (players: readonly string[]) =>
      `The finished board of the case study. ${players.join(' ')}`,
  },

  rules: RULES,
  rulesInline: RULES_INLINE,
  pools: POOLS,
  checks: CHECKS,

  board: {
    heading: (n: number) => (n === 1 ? 'The player' : `The ${word(n)} players`),
    beforeSpan: (from: string, to: string) => `${from} to ${to}`,
    beforeAxis: 'Standing by ScoutLens rank in position',
    afterSpan: (from: string) => `${from} to`,
    afterAxis: 'Second-half percentile in position',
    bestTop: 'best at the top',
    bestRight: 'best to the right',
    hitLine: 'Hit line',
    playAgain: 'Play again',
    legendPicked: 'ScoutLens pick',
    legendPlain: 'Not picked',
    legendHit: 'Filled with a yellow ring: above the line',
    legendMiss: 'Hollow: below the line',
    legendLine: (percentile: number) => `Yellow line: the ${ordinal(percentile)} percentile`,
    cutLabel: (n: number) => `Top ${n}`,
    joins:
      'The line joins two results and does not show the weeks between. Depth on the board is the role, not a position played.',
    summary: (players: readonly string[]) =>
      `A board split at the freeze date, standing before on one half and after on the other. ${players.join(' ')}`,
    playerSummary: (name: string, stamp: string, detail: string) => `${name}: ${stamp}. ${detail}`,
    before: (rank: number | null, pool: number, position: Position | null) =>
      rank === null
        ? 'Not ranked before the freeze.'
        : `${ordinal(rank)} of ${pool} ${position ? POOLS[position] : 'players'} before the freeze.`,
    // Not "hit" or "miss": some of these players were on nobody's list.
    after: (percentile: number | null, hit: boolean | null) =>
      percentile === null
        ? 'Second half: barely played.'
        : `Second half: percentile ${exact(percentile)}, ${hit ? 'above' : 'below'} the line.`,
  },

  cards: {
    label: 'What was known on the day',
    rank: (rank: number | null, pool: number, position: Position | null) =>
      rank === null
        ? 'Not ranked.'
        : `${ordinal(rank)} of ${pool} ${position ? POOLS[position] : 'players'}.`,
    listed: (n: number) => `On the shortlist of ${n} for the position.`,
    notListed: (n: number) => `Not on the shortlist of ${n} for the position.`,
    also: (lists: readonly string[]) => `Also picked by: ${listNames(lists)}.`,
    measures: (position: Position | null) =>
      `Key measures, percentile among ${position ? POOLS[position] : 'players'}`,
    similar: 'Looked most similar on the day',
    profile: (name: string) => `Open ${name}’s profile`,
    fullSeason:
      'Profiles show the full season, including what came after the freeze date of this study.',
  },

  whole: {
    heading: (n: number) => `All ${n} picks, hits and misses`,
    /** `theirs` is null when there is no goals-plus-assists list to set beside ScoutLens. */
    lead: (hits: number, picks: number, theirs: number | null, shared: number): string => {
      const ours =
        hits === 0
          ? `None of the ${picks} were hits.`
          : hits === picks
            ? `All ${picks} were hits.`
            : `${hits} of ${picks} ${hits === 1 ? 'was a hit' : 'were hits'}.`;
      if (theirs === null) return ours;
      const count =
        theirs !== hits
          ? `had ${theirs === 0 ? 'none' : theirs}`
          : hits === 0
            ? 'had none either'
            : `also had ${theirs}`;
      const overlap =
        shared === 0
          ? 'the two lists share no players'
          : shared === picks
            ? 'the two lists name the same players'
            : `the two lists share ${shared * 2 < picks ? 'only ' : ''}${shared} ${shared === 1 ? 'player' : 'players'}`;
      return `${ours} Goals plus assists ${count}, and ${overlap}.`;
    },
    board: 'Where each pick finished',
    switch: 'List to show',
    boardNote:
      'Each lane is a position. Higher is better on wide screens, further right on small ones. Select a magnet for the player.',
    nudged: 'Magnets that would overlap are moved slightly; the exact figure is on each one.',
    scoutlensTone: 'Red: a ScoutLens pick.',
    otherTone: 'Blue: on this list only.',
    hit: 'Hit',
    miss: 'Miss',
    hitLine: (percentile: number) =>
      `Yellow line: the hit line, ${ordinal(percentile)} percentile.`,
    percentile: (percentile: number) => `Second-half percentile ${exact(percentile)}`,
    rank: (list: string, rank: number) => `${list}: ${ordinal(rank)} in position`,
    magnet: (name: string, position: string, hit: boolean) =>
      `${name}, ${position}, ${hit ? 'hit' : 'miss'}`,
    profile: 'Profile',
    overlap: (shared: number, of: number) =>
      `${shared} of these ${of} picks are also ScoutLens picks.`,
    bench: 'Barely played after the freeze, counted as misses',
    notScored: 'Goalkeepers, not scored',
    none: 'Nobody.',
  },

  rates: {
    heading: 'Hit rates',
    main: 'Main scoring',
    mainNote: 'VAEP per 90 after the freeze. This decides the verdict.',
    noShots: 'Without shots',
    noShotsNote: 'The same picks, scored with the value of shots left out.',
    of: (hits: number, picks: number) => `${exact(hits)} of ${picks}`,
    onAverage: 'on average',
    interval: (rule: string, rate: number, lo: number | null, hi: number | null) =>
      lo === null || hi === null
        ? `${rule}: ${percent(rate)}`
        : `${rule}: ${percent(rate)}, 95% interval ${percent(lo)} to ${percent(hi)}`,
    luck: (rate: number, lo: number | null, hi: number | null) =>
      lo === null || hi === null
        ? `Random: ${percent(rate)} on average`
        : `Random: ${percent(rate)} on average, range of luck ${percent(lo)} to ${percent(hi)}`,
    passMark: (hits: number) => `Dashed line: ${hits} hits, the number needed to be clear of luck.`,
    key: 'Dot: hit rate. Line: 95% interval. For random, the line is a range of luck, not an interval.',
    scale: ['0%', '50%', '100%'],
    aheadNotProven: (lists: readonly string[]) =>
      `ScoutLens is ahead of ${listNames(lists)}, but not by enough to rule out luck.`,
    allChecks: 'Show every check',
    checksCaption: 'Hits in every sensitivity check: main scoring, then without shots',
    checkColumn: 'Check',
    checkCell: (main: number, other: number) => `${exact(main)} / ${exact(other)}`,
    checkOf: (picks: number) => `of ${picks}`,
    checksNote: 'Each cell shows hits by the main scoring, then without shots.',
    correlation: (n: number, r: number, lo: number | null, hi: number | null) => {
      const figures = `correlation ${r.toFixed(2)}${lo === null || hi === null ? '' : `, interval ${lo.toFixed(2)} to ${hi.toFixed(2)}`}`;
      const reading =
        lo !== null && lo > 0
          ? 'a higher ScoutLens score went with a better second half'
          : hi !== null && hi < 0
            ? 'a higher ScoutLens score went with a worse second half'
            : 'the ScoutLens score showed no clear link with the second half';
      return `Across all ${n} players in the whole ranking, ${reading} (${figures}).`;
    },
  },

  wrong: {
    heading: 'Where ScoutLens was wrong',
    /** `theirs` counts the hits goals plus assists had that ScoutLens did not. */
    lead: (missed: number, picks: number, theirs: number): string => {
      const ours =
        missed === 0
          ? `None of its ${picks} picks missed`
          : missed === picks
            ? `All ${picks} of its picks missed`
            : `${missed} of its ${picks} picks missed`;
      const other =
        theirs === 0
          ? 'no hit it did not'
          : `${theirs} ${theirs === 1 ? 'hit' : 'hits'} it did not`;
      const joint = missed === 0 && theirs > 0 ? 'but' : 'and';
      return `${ours}, ${joint} goals plus assists had ${other}.`;
    },
    missedHeading: (n: number) => (n > 1 ? 'The players it missed' : 'The player it missed'),
    noneMissed: 'ScoutLens missed none of the players this study asked about.',
    scoreHeading: 'ScoutLens score on the day',
    lastPicked: (name: string) => `${name}, the last one picked`,
    gap: (points: number) => `${exact(points)} points short of a place`,
    gapSummary: (name: string, score: number, last: string, lastScore: number) =>
      `${name} scored ${exact(score)}; ${last}, the last picked, scored ${exact(lastScore)}.`,
    notContradicted: (name: string) =>
      `${name} was not picked, and the second half did not prove that wrong on this measure.`,
    notContradictedLimit:
      'The measure cannot see work off the ball, so this is weak evidence either way.',
    fallHeading: 'The biggest fall',
    noFall: 'No ScoutLens pick who played went down.',
    fall: (name: string, rank: number, to: number) =>
      `${name} was ${ordinal(rank)} in position on the day and reached second-half percentile ${exact(to)}.`,
    /** The two lines beside each end of the fall. */
    fallFrom: (rank: number): [string, string] => [`${ordinal(rank)} in position`, 'on the day'],
    fallTo: (to: number): [string, string] => [`Percentile ${exact(to)}`, 'in the second half'],
    positionsHeading: 'Hits by position, worst first',
    nobody: 'Nobody.',
    positionRow: (hits: number, picks: number) => `${hits} of ${picks}`,
    missesHeading: 'Every miss, by name',
    noMisses: 'Every pick was a hit.',
    barely: 'barely played',
    theirsHeading: 'Hits that goals plus assists had and ScoutLens did not',
    noTheirs: 'There were none.',
  },

  method: {
    heading: 'How it was done',
    steps: [
      { id: 'freeze', title: 'Freeze' },
      { id: 'pick', title: 'Pick' },
      { id: 'wait', title: 'Wait' },
      { id: 'score', title: 'Score' },
    ],
    freeze: (date: string, before: number) =>
      `The data was cut at ${date}. ScoutLens was rebuilt from the ${matches(before)} played before it, and every model fitted again on those alone.`,
    pick: (n: number, minutes: number) =>
      `It named the top ${n} in each outfield position, from players with at least ${minutes} minutes.`,
    wait: (after: number, last: string) =>
      `The ${matches(after)} from then to ${last} took no part in picking anyone.`,
    score: (percentile: number, minutes: number) =>
      `A pick is a hit at the ${ordinal(percentile)} percentile or better in VAEP per 90, which values actions by how they change the chance of scoring and conceding. Under ${minutes} minutes counts as a miss.`,
    limitsHeading: 'What this does not prove',
    limits: (picks: number) => [
      `This is one league, one season and ${picks} picks. Only a large effect could show.`,
      'The rule knows nothing about price or fame, so this is no test of finding unknowns.',
      'It is not a clean blind test. The rules were written by people who knew how the season ended.',
      'The measure cannot see positioning or work off the ball, and half a season is noisy.',
    ],
    linksHeading: 'Read the evidence',
  },
} as const;

/** The one-line answer, for whichever verdict the data gives. */
export function answerText(answer: ShortAnswer): string {
  const words = caseStudyStrings.shortAnswer;
  switch (answer.headline) {
    case 'yes':
      return words.yes(answer.found);
    case 'partly':
      return words.partly(answer.found, answer.missed);
    case 'not_these_three':
      return words.not_these_three(answer.missed);
    case 'no':
      return words.no(answer.reason ?? 'random', answer.found, answer.missed);
  }
}
