import { describe, expect, it } from 'vitest';
import {
  lastPlayingPeriod,
  minutesPlayed,
  parseClock,
  parseTimestampMs,
  spellSeconds,
} from './minutes.ts';

/** Period 1 ended 47:10 (2 min 10 s of stoppage), period 2 ended 93:40 (3 min 40 s). */
const ENDS = { 1: 47 * 60 + 10, 2: 93 * 60 + 40 };

describe('clock parsing', () => {
  it('parses MM:SS including minutes above 59', () => {
    expect(parseClock('00:00')).toBe(0);
    expect(parseClock('93:40')).toBe(5620);
    expect(parseClock('45:00.000')).toBe(2700);
    expect(parseClock('nope')).toBeNull();
    expect(parseClock(null)).toBeNull();
  });
  it('parses event timestamps to ms', () => {
    expect(parseTimestampMs('00:47:10.000')).toBe(2_830_000);
    expect(parseTimestampMs('00:00:01.5')).toBe(1500);
    expect(parseTimestampMs('x')).toBeNull();
  });
});

describe('spellSeconds', () => {
  it('a full-match player gets real elapsed time including both stoppages (95.83 min, not 90)', () => {
    const s = spellSeconds({ from: '00:00', to: null, from_period: 1, to_period: null }, ENDS);
    expect(s).toBe(2830 + 2920);
    expect((s as number) / 60).toBeCloseTo(95.8333, 3);
  });

  it('a substitute-off in period 2 stops at his clock time', () => {
    expect(spellSeconds({ from: '00:00', to: '60:20', from_period: 1, to_period: 2 }, ENDS)).toBe(
      2830 + (3620 - 2700),
    );
  });

  it('a substitute-on in period 2 runs to the real end of the match', () => {
    expect(spellSeconds({ from: '60:20', to: null, from_period: 2, to_period: null }, ENDS)).toBe(
      5620 - 3620,
    );
  });

  it('a change in first-half stoppage time (46:30) counts the minutes beyond 45', () => {
    expect(spellSeconds({ from: '00:00', to: '46:30', from_period: 1, to_period: 1 }, ENDS)).toBe(
      2790,
    );
    expect(spellSeconds({ from: '46:30', to: null, from_period: 1, to_period: null }, ENDS)).toBe(
      2830 - 2790 + 2920,
    );
  });

  it('a spell crossing half time includes the first-half stoppage', () => {
    expect(spellSeconds({ from: '30:00', to: '60:00', from_period: 1, to_period: 2 }, ENDS)).toBe(
      2830 - 1800 + (3600 - 2700),
    );
  });

  it('extra time is stacked and the shoot-out (period 5) is ignored', () => {
    const ends = { 1: 2700, 2: 5400, 3: 6300, 4: 7200, 5: 7300 };
    expect(lastPlayingPeriod(ends)).toBe(4);
    expect(spellSeconds({ from: '00:00', to: null, from_period: 1, to_period: null }, ends)).toBe(
      7200,
    );
  });

  it('is null for an unparseable clock or a period with no known end', () => {
    expect(
      spellSeconds({ from: 'bad', to: null, from_period: 1, to_period: null }, ENDS),
    ).toBeNull();
    expect(
      spellSeconds({ from: '00:00', to: '60:00', from_period: 1, to_period: 2 }, { 2: 5620 }),
    ).toBeNull();
    expect(
      spellSeconds({ from: '00:00', to: null, from_period: 1, to_period: null }, {}),
    ).toBeNull();
  });
});

describe('minutesPlayed', () => {
  it('sums spells: a position change mid-match does not change the total', () => {
    const m = minutesPlayed(
      [
        { from: '00:00', to: '30:00', from_period: 1, to_period: 1 },
        { from: '30:00', to: null, from_period: 1, to_period: null },
      ],
      ENDS,
    );
    expect(m).toBeCloseTo(5750 / 60, 10);
  });
  it('is null for no spells', () => {
    expect(minutesPlayed([], ENDS)).toBeNull();
  });
});
