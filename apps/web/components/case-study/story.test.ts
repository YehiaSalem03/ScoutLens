import { describe, expect, it } from 'vitest';
import { makeCaseStudy } from '@/test/case-study';
import type { CaseStudy, CaseStudyPlayer } from '@/lib/api';
import { caseStudyStrings, listNames } from '@/lib/strings-case-study';
import {
  benchOf,
  biggestFall,
  boardEntries,
  closingTally,
  cutStanding,
  gapToLastPick,
  hitsOnlyBy,
  landingOrder,
  listOverlap,
  mainRate,
  missedPlayers,
  misses,
  notScored,
  passMark,
  positionRecords,
  scoredGroups,
  shortAnswer,
  standing,
} from './story';

const study = makeCaseStudy();
const [kante, mahrez, vardy] = study.players as [CaseStudyPlayer, CaseStudyPlayer, CaseStudyPlayer];
const names = (rows: { player_name: string }[]) => rows.map((r) => r.player_name);
const empty: CaseStudy = { ...study, picks: [], players: [], rates: [], groups: [] };

const failed = (beats: Partial<CaseStudy['verdict']>, hits: number): CaseStudy => ({
  ...study,
  verdict: { ...study.verdict, passes: false, headline: 'no', ...beats },
  rates: study.rates.map((r) => (r.rule === 'scoutlens' ? { ...r, hits } : r)),
});

describe('standing', () => {
  it('puts the first rank near the top and has none without a rank or a pool', () => {
    expect(standing(1, 10)).toBe(95);
    expect(standing(10, 10)).toBe(5);
    expect(standing(null, 10)).toBeNull();
    expect(standing(1, 0)).toBeNull();
  });

  it('cuts between the last pick and the next player', () => {
    expect(cutStanding(10, 3)).toBe(70);
    expect(cutStanding(2, 3)).toBe(0);
    expect(cutStanding(0, 3)).toBeNull();
  });
});

describe('the three players', () => {
  it('has all four labels, landing with the misses last and ties by rank then id', () => {
    const as = (label: CaseStudyPlayer['label'], rank: number | null, player_id: number) => ({
      ...kante,
      label,
      rank,
      player_id,
    });
    const order = landingOrder([
      as('missed', null, 1),
      as('missed', 9, 3),
      as('missed', 9, 2),
      as('found_not_held_up', 2, 4),
      as('not_found_not_contradicted', 8, 5),
      as('found_held_up', 1, 6),
    ]);
    expect(order.map((p) => p.player_id)).toEqual([6, 5, 4, 2, 3, 1]);
    expect(Object.keys(caseStudyStrings.stamps)).toHaveLength(4);
    expect(landingOrder([])).toEqual([]);
  });

  it('counts who finished above the line and who was picked', () => {
    expect(closingTally(study.players)).toEqual({ total: 3, above: 2, picked: 1 });
    expect(caseStudyStrings.closing(3, 2, 1)).toBe(
      'Two of the three finished above the line. ScoutLens had picked one of them.',
    );
    expect(caseStudyStrings.closing(3, 0, 0)).toBe('None of the three finished above the line.');
    expect(caseStudyStrings.closing(3, 1, 0)).toBe(
      'One of the three finished above the line. ScoutLens had not picked that one.',
    );
    expect(caseStudyStrings.closing(3, 3, 3)).toBe(
      'All three finished above the line. ScoutLens had picked all of them.',
    );
    expect(missedPlayers(study.players)).toEqual([vardy]);
  });

  it('measures the gap to the last pick, only for a player left out with a score', () => {
    expect(gapToLastPick(study, vardy)).toMatchObject({ score: 70, lastScore: 75, gap: 5 });
    expect(gapToLastPick(study, mahrez)).toBeNull();
    expect(gapToLastPick(study, { ...vardy, score: null })).toBeNull();
    expect(gapToLastPick(empty, vardy)).toBeNull();
  });
});

describe('the short answer', () => {
  it('names found and missed for a shortlist that passes', () => {
    const answer = shortAnswer(study);
    expect(answer).toEqual({
      headline: 'partly',
      reason: null,
      found: [mahrez.player_name.split(' ').at(-1)],
      missed: [vardy, kante].map((p) => p.player_name.split(' ').at(-1)),
    });
  });

  it('says which bar a failed shortlist fell short of', () => {
    const ga = mainRate(study, 'goals_assists')!.hits;
    const no = { beats_goals_assists: false };
    expect(shortAnswer(failed(no, ga)).reason).toBe('goals_assists_level');
    expect(shortAnswer(failed(no, ga - 1)).reason).toBe('goals_assists_better');
    expect(shortAnswer(failed({ beats_most_minutes: false }, 0)).reason).toBe(
      'most_minutes_better',
    );
    expect(shortAnswer(failed({ beats_random: false }, 15)).reason).toBe('random');
  });

  it('has words for all four verdicts', () => {
    const say = caseStudyStrings.shortAnswer;
    expect(say.yes(['A', 'B', 'C'])).toContain('A, B and C');
    expect(say.partly(['A'], ['B'])).toMatch(/^Partly\./);
    expect(say.not_these_three(['A', 'B'])).toMatch(/^No, not these three\./);
    expect(say.no('goals_assists_level', ['A'], ['B', 'C'])).toBe(
      'No. Goals plus assists did as well, and ScoutLens missed B and C.',
    );
    expect(say.no('random', ['A'], [])).toContain('could be luck');
    expect(listNames([])).toBe('');
  });
});

describe('the picks', () => {
  it('keeps goalkeepers and barely played picks off the board', () => {
    expect(notScored(study, 'scoutlens')).toHaveLength(3);
    expect(benchOf(study, 'scoutlens')).toHaveLength(1);
    const entries = boardEntries(study);
    expect(new Set(entries.map((e) => e.player_id)).size).toBe(entries.length);
    expect(entries).toHaveLength(19);
    expect(entries[0]?.ranks).toEqual({ scoutlens: 1, goals_assists: 1, most_minutes: 1 });
    expect(scoredGroups(study)).toEqual(['CB', 'FB', 'DM_CM', 'AM_W', 'ST']);
  });

  it('compares the lists', () => {
    expect(listOverlap(study, 'scoutlens', 'goals_assists')).toEqual({ shared: 10, of: 15 });
    expect(misses(study)).toHaveLength(4);
    expect(names(hitsOnlyBy(study))).toEqual([vardy.player_name]);
  });

  it('finds the biggest fall and the worst position', () => {
    const fall = biggestFall(study)!;
    expect([fall.pick.position_group, fall.pick.rank, fall.to]).toEqual(['ST', 2, 5]);
    expect(fall.from).toBeCloseTo(standing(2, 7)!);
    expect(positionRecords(study)[0]).toEqual({ position_group: 'ST', hits: 1, picks: 3 });
    expect(positionRecords(study).at(-1)).toMatchObject({ hits: 3 });
  });

  it('puts the larger position first when two are equally bad', () => {
    const extra = study.picks.find((p) => p.rule === 'scoutlens' && p.position_group === 'CB')!;
    const more = [4, 5, 6].map((rank) => ({ ...extra, rank, hit: rank === 4 ? false : true }));
    const tied = { ...study, picks: [...study.picks, ...more] };
    const records = positionRecords(tied);
    expect(records[0]?.position_group).toBe('ST');
    expect(records.find((r) => r.position_group === 'CB')).toMatchObject({ hits: 5, picks: 6 });
  });

  it('scales the pass mark to the picks', () => {
    expect(passMark(study)).toBeCloseTo(9 / 15);
  });

  it('copes with empty lists and missing values', () => {
    expect(boardEntries(empty)).toEqual([]);
    expect(biggestFall(empty)).toBeNull();
    expect(positionRecords(empty)).toEqual([]);
    expect(misses(empty)).toEqual([]);
    expect(passMark(empty)).toBeNull();
    expect(listOverlap(empty, 'scoutlens', 'most_minutes')).toEqual({ shared: 0, of: 0 });
    expect(shortAnswer(empty)).toMatchObject({ found: [], missed: [] });
    const unplaced = { ...study, picks: study.picks.map((p) => ({ ...p, percentile: null })) };
    expect(biggestFall(unplaced)).toBeNull();
    expect(boardEntries(unplaced)).toEqual([]);
  });
});
