import { describe, expect, it } from 'vitest';
import { makeCaseStudy } from '@/test/case-study';
import type { CaseStudy, CaseStudyPlayer } from '@/lib/api';
import { caseStudyStrings, listNames } from '@/lib/strings-case-study';
import {
  DANGER_VIEW,
  benchOf,
  biggestFall,
  boardEntries,
  closingTally,
  combinedRecord,
  cutStanding,
  dangerRecord,
  featuredFinds,
  finds,
  notOnMostMinutes,
  officialRecord,
  placeInPosition,
  tally,
  together,
  gapToLastPick,
  headToHead,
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
  sourceOf,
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
    expect(entries[0]?.ranks).toEqual({
      scoutlens: 1,
      goals_assists: 1,
      most_minutes: 1,
      combined: 1,
    });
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

describe('what was added later', () => {
  const { combined, danger } = caseStudyStrings;
  const before = makeCaseStudy({ additions: false });

  it('reads both off the results, and neither off results scored before them', () => {
    expect(dangerRecord(study)).toEqual({ hits: 4, theirHits: 6, proven: false });
    expect(combinedRecord(study)).toEqual({
      names: 15,
      random: 5,
      including: [mahrez, vardy].map((p) => p.player_name.split(' ').at(-1)),
      hits: 8,
      ours: 11,
      theirs: 10,
      noShots: 4,
      theirsNoShots: 4,
    });
    expect(dangerRecord(before)).toBeNull();
    expect(combinedRecord(before)).toBeNull();
    expect(before.rates.some((r) => r.view === DANGER_VIEW || r.rule === 'combined')).toBe(false);
  });

  it('leaves the headline and the pass mark as they were', () => {
    expect(shortAnswer(study)).toEqual(shortAnswer(before));
    expect(passMark(study)).toBe(passMark(before));
    expect(headToHead(study)).toEqual(headToHead(before));
  });

  it('says which list each combined name came from', () => {
    const at = (rank: number) =>
      study.picks.find(
        (p) => p.rule === 'combined' && p.position_group === 'CB' && p.rank === rank,
      )!.player_id;
    expect([1, 2, 3].map((rank) => sourceOf(study, at(rank)))).toEqual([
      'both',
      'scoutlens',
      'goals_assists',
    ]);
  });

  it('words the danger lead for any result', () => {
    expect(danger.lead(11, 9)).toContain('ScoutLens had 11 hits and goals plus assists had 9.');
    expect(danger.limits(2, false)[1]).toBe('The lead is two hits, which could be luck.');
    expect(danger.limits(1, true)[1]).toBe(
      'The lead is one hit, more than luck would be likely to give.',
    );
    expect(danger.limits(-2, false)[1]).toBe('ScoutLens is two hits behind, which could be luck.');
    expect(danger.limits(0, false)[1]).toBe('The two are level on it, so neither is ahead.');
    expect(danger.limits(0, false)).toHaveLength(4);
  });

  it('words the combined block for any result', () => {
    expect(combined.lead(25, 15, ['Mahrez', 'Vardy'], 6.8)).toBe(
      'Taking turns between ScoutLens and goals plus assists gives 25 names. 15 had a strong second half, including Mahrez and Vardy. Random picks average about 7.',
    );
    expect(combined.lead(25, 0, [], 6.8)).toContain('None had a strong second half.');
    const real = { hits: 15, ours: 13, theirs: 13, noShots: 13, theirsNoShots: 15 };
    const said = combined.limits(real);
    expect(said).toHaveLength(4);
    expect(said[0]).toBe('It was added after the results were known. ScoutLens alone had 13.');
    expect(said[2]).toMatch(/^Two more hits than either list alone could be luck\./);
    expect(said[3]).toBe(
      'Without the value of shots, goals plus assists did better on its own: 15 against 13.',
    );
    expect(combined.limits({ ...real, hits: 13 })[2]).toMatch(/^It had no more hits/);
    expect(combined.limits({ ...real, hits: 12 })[2]).toMatch(/^It had fewer hits/);
    expect(combined.limits({ ...real, theirsNoShots: 13 })[3]).toContain('did as well: 13 each.');
    expect(combined.limits({ ...real, theirsNoShots: 11 })[3]).toContain('13 against 11.');
  });
});

describe('the lead sentences', () => {
  const { whole, wrong } = caseStudyStrings;

  it('counts ScoutLens beside goals plus assists', () => {
    expect(headToHead(study)).toEqual({
      picks: 15,
      hits: mainRate(study, 'scoutlens')!.hits,
      theirHits: mainRate(study, 'goals_assists')!.hits,
      shared: 10,
      missed: 4,
      theirsOnly: 1,
    });
    expect(headToHead(empty)).toMatchObject({ picks: 0, missed: 0, theirsOnly: 0 });
  });

  it('reads well for equal, unequal, none and one', () => {
    expect(whole.lead(13, 25, 13, 3)).toBe(
      '13 of 25 were hits. Goals plus assists also had 13, and the two lists share only 3 players.',
    );
    expect(whole.lead(1, 25, 14, 1)).toBe(
      '1 of 25 was a hit. Goals plus assists had 14, and the two lists share only 1 player.',
    );
    expect(whole.lead(0, 15, 0, 0)).toBe(
      'None of the 15 were hits. Goals plus assists had none either, and the two lists share no players.',
    );
    expect(whole.lead(15, 15, 0, 15)).toBe(
      'All 15 were hits. Goals plus assists had none, and the two lists name the same players.',
    );
    expect(whole.lead(9, 15, 8, 10)).toContain('share 10 players');
    expect(whole.lead(9, 15, null, 0)).toBe('9 of 15 were hits.');
  });

  it('says what was missed and what the other list had', () => {
    expect(wrong.lead(12, 25, 12)).toBe(
      '12 of its 25 picks missed, and goals plus assists had 12 hits it did not.',
    );
    expect(wrong.lead(1, 15, 1)).toBe(
      '1 of its 15 picks missed, and goals plus assists had 1 hit it did not.',
    );
    expect(wrong.lead(0, 15, 0)).toBe(
      'None of its 15 picks missed, and goals plus assists had no hit it did not.',
    );
    expect(wrong.lead(0, 15, 2)).toContain('missed, but goals plus assists had 2 hits');
    expect(wrong.lead(15, 15, 0)).toMatch(/^All 15 of its picks missed/);
  });
});

/** The fixture's combined list made better than both lists. */
const better: CaseStudy = {
  ...study,
  rates: study.rates.map((r) => (r.rule === 'combined' ? { ...r, hits: 12 } : r)),
};
const idsOf = (s: CaseStudy) => finds(s).map((f) => f.pick.player_id);
/** The study with one of its players under another id. */
const renumbered = (from: number, to: number): CaseStudy => ({
  ...study,
  picks: study.picks.map((p) => (p.player_id === from ? { ...p, player_id: to } : p)),
});

describe('what only ScoutLens found', () => {
  it('turns a percentile back into a place', () => {
    expect(placeInPosition(98.5294, 34)).toBe(1);
    expect(placeInPosition(70, 8)).toBe(3);
    expect(placeInPosition(100, 1)).toBe(1);
  });

  it('lists the hits goals plus assists did not have, by place and then more peers', () => {
    expect(names(finds(study).map((f) => f.pick))).toEqual(['Sam Cedar', 'Sam Gorse']);
    expect(finds(study).map((f) => [f.place, f.peers])).toEqual([
      [3, 8],
      [3, 7],
    ]);
    expect(finds(empty)).toEqual([]);
    expect(finds({ ...study, groups: [] })[0]!.place).toBeNull();
  });

  it('names the chosen players first when found, else the best placed', () => {
    const chosen = (s: CaseStudy) => featuredFinds(finds(s)).map((f) => f.pick.player_id);
    expect(chosen(study)).toEqual(idsOf(study));
    const last = idsOf(study)[1]!;
    expect(chosen(renumbered(last, 3629))).toEqual([3629, idsOf(study)[0]]);
  });

  it('counts those the most minutes list did not have either', () => {
    expect(notOnMostMinutes(study, finds(study))).toBe(0);
    expect(notOnMostMinutes({ ...study, picks: [] }, finds(study))).toBe(2);
  });
});

describe('the two lists together', () => {
  it('shows only when better than both lists', () => {
    expect(together(study)).toBeNull();
    expect(together(better)?.hits).toBe(12);
    expect(together(makeCaseStudy({ additions: false }))).toBeNull();
  });

  it('adds its row to the tally only then', () => {
    expect(tally(study).rows.map((r) => r.rule)).toEqual(['scoutlens', 'goals_assists', 'random']);
    expect(tally(better).rows[0]).toEqual({ rule: 'combined', hits: 12 });
    expect(tally(better).picks).toBe(15);
    expect(tally(empty).rows).toEqual([]);
    expect(officialRecord(study).combined).toBe(false);
    expect(officialRecord(better)).toMatchObject({
      headline: 'partly',
      ours: 11,
      theirs: 10,
      picks: 15,
      combined: true,
    });
  });
});
