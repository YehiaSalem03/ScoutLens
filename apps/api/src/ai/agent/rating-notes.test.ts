import { describe, expect, it } from 'vitest';
import { DIFFERENT_JOBS } from '../../compare/compare.cards';
import { RATING_LIMITS, RATING_PLURALS } from '../../players/rating-card';
import { figure, RATING_UNIT } from './data/figures';
import { jobsNote, limitsNote, listedFigures, withRatingNotes } from './rating-notes';
import type { ToolResult } from './results';

// Invented players, teams and figures throughout.
function result(tool: string, data: Record<string, unknown>, extra = {}): ToolResult {
  return {
    handle: 'q1',
    tool,
    args: {},
    title: tool,
    summary: null,
    data,
    entities: [],
    cards: [],
    caveats: [],
    ...extra,
  };
}

const report = (name: string, group: 'MID6' | 'MID8', between = false) =>
  result('player_report', {
    name,
    position_rating: {
      rating: figure(77, `${name} rating`, RATING_UNIT),
      rank: figure(4, `${name} rating, rank of 36`, 'rank', { pool: RATING_PLURALS[group] }),
      ...(between ? { between_roles: true } : {}),
    },
  });

const list = (midfield: 'six' | 'eight', players: Array<Record<string, unknown>>) =>
  result('rank_players', { players }, { args: { midfield } });

const both =
  'Alan Testman plays as a holding midfielder (6); Bo Sample plays as a box-to-box player or playmaker (8).';

describe('jobsNote', () => {
  it('is said when a 6 and an 8 were both reported on', () => {
    const note = jobsNote([report('Alan Testman', 'MID6'), report('Bo Sample', 'MID8')]);
    expect(note).toBe(`${both} ${DIFFERENT_JOBS}`);
  });

  it('counts neither two of a kind nor a player between roles', () => {
    expect(jobsNote([report('Alan Testman', 'MID6'), report('Cy Other', 'MID6')])).toBeNull();
    expect(
      jobsNote([report('Alan Testman', 'MID6'), report('Bo Sample', 'MID8', true)]),
    ).toBeNull();
  });

  it('names the first of each list, passing over a player between roles', () => {
    const sixes = list('six', [
      { name: 'Cy Other', between_roles: true },
      { name: 'Alan Testman' },
    ]);
    const eights = list('eight', [{ name: 'Bo Sample' }]);
    expect(jobsNote([sixes, eights])).toBe(`${both} ${DIFFERENT_JOBS}`);
    expect(jobsNote([sixes])).toBeNull();
  });

  it("gives a card's own notice and no second one", () => {
    const given = `Someone and another. ${DIFFERENT_JOBS}`;
    const card = result('get_card', {}, { caveats: [given] });
    const results = [report('Alan Testman', 'MID6'), report('Bo Sample', 'MID8'), card];
    expect(withRatingNotes(results, [], [given])).toEqual([given]);
  });
});

describe('limitsNote', () => {
  it.each([
    ['a score', { unit: RATING_UNIT, label: 'Alan Testman rating' }],
    ['a rank', { unit: 'rank', label: 'Alan Testman rating, rank of 36 holding midfielders' }],
    ['a would-be rank', { unit: 'would rank', label: 'Alan Testman rating, would rank' }],
  ])('follows %s', (_, shown) => {
    expect(limitsNote([shown])).toBe(RATING_LIMITS);
  });

  it('leaves other figures alone', () => {
    expect(limitsNote([{ unit: 'rank', label: 'Testford points, league rank of 20' }])).toBeNull();
    expect(limitsNote([{ unit: 'rating', label: 'Alan Testman match rating' }])).toBeNull();
  });

  it('comes before other notes, within the limit of two', () => {
    const results = [report('Alan Testman', 'MID6'), report('Bo Sample', 'MID8')];
    const notes = withRatingNotes(results, listedFigures(results), ['Another note.']);
    expect(notes).toEqual([`${both} ${DIFFERENT_JOBS}`, RATING_LIMITS]);
  });
});
