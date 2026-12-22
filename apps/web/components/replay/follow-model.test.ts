import { describe, expect, it } from 'vitest';
import type { MatchDetail, MatchPlayerStats, ReplayFrame } from '@/lib/api';
import {
  finalRows,
  liveRating,
  liveRows,
  minutesOnPitch,
  sanitiseFollow,
  totalsByPlayer,
} from './follow-model';

type Event = ReplayFrame['event'];
function frame(
  idx: number,
  event: Partial<Event> = {},
  over: Partial<ReplayFrame> = {},
): ReplayFrame {
  return {
    idx,
    period: 1,
    minute: idx,
    second: 0,
    t_ms: idx * 60_000,
    event: {
      type: 'Pass',
      outcome: null,
      team_id: 1,
      side: 'home',
      player_id: 10,
      player_name: 'Ann',
      key_pass_player_id: null,
      x: 50,
      y: 40,
      end_x: 60,
      end_y: 40,
      xg: null,
      xt_added: null,
      aerial_won: false,
      aerial_lost: false,
      counterpress: false,
      ...event,
    },
    score: { home: 0, away: 0 },
    xg: null,
    momentum: null,
    sub_impact: null,
    final: false,
    ...over,
  };
}

const match = {
  match_id: 1,
  comp_season: 'c_1',
  home: { team_id: 1, name: 'Alpha' },
  away: { team_id: 2, name: 'Beta' },
  lineups: {
    home: [
      {
        player_id: 10,
        name: 'Ann Legal',
        nickname: 'Ann',
        started: true,
        minutes: 90,
        position_group: 'ST',
      },
      {
        player_id: 11,
        name: 'Cat',
        nickname: null,
        started: true,
        minutes: 90,
        position_group: 'AM_W',
      },
      {
        player_id: 12,
        name: 'Sub',
        nickname: null,
        started: false,
        minutes: 20,
        position_group: 'ST',
      },
    ],
    away: [
      {
        player_id: 20,
        name: 'Bob',
        nickname: null,
        started: true,
        minutes: 90,
        position_group: 'CB',
      },
    ],
  },
  substitutions: [
    {
      team_id: 1,
      side: 'home',
      minute: 70,
      t_ms: 0,
      player_off: { player_id: 11, name: 'Cat', nickname: null },
      player_on: { player_id: 12, name: 'Sub', nickname: null },
    },
  ],
} as unknown as MatchDetail;

/** Ann passes (10 -> 11 completes, one fails), Cat crosses and Ann scores from a 0.4 chance. */
const frames = [
  frame(1, { type: 'Pass', outcome: null, xt_added: 0.02 }),
  frame(2, { type: 'Pass', outcome: 'Incomplete' }),
  frame(3, { type: 'Pass', player_id: 11, xt_added: 0.02 }),
  frame(4, { type: 'Shot', outcome: 'Goal', xg: 0.4, key_pass_player_id: 11, x: 110 }),
  frame(5, { type: 'Duel', outcome: 'Won', player_id: 20, team_id: 2, side: 'away' }),
  frame(6, { type: 'Dispossessed', player_id: 20, team_id: 2, side: 'away' }),
  // A shoot-out kick must not count.
  frame(7, { type: 'Shot', outcome: 'Goal', xg: 0.8, key_pass_player_id: 11 }, { period: 5 }),
];

describe('totalsByPlayer', () => {
  it('counts a player from the frames: events, passes, shots, goals, xG and xT', () => {
    const ann = totalsByPlayer(frames).get(10)!;
    expect(ann).toMatchObject({ events: 3, passes: 2, passesCompleted: 1, shots: 1, goals: 1 });
    expect(ann.xg).toBeCloseTo(0.4);
    expect(ann.xt).toBeCloseTo(0.02);
    expect(ann.touches).toBe(3);
  });

  it('credits the passer with xA and an assist from the shot key pass', () => {
    const cat = totalsByPlayer(frames).get(11)!;
    expect(cat.xa).toBeCloseTo(0.4);
    expect(cat.assists).toBe(1);
  });

  it('counts won duels and turnovers, and leaves xG null when no shot had a value', () => {
    const bob = totalsByPlayer(frames).get(20)!;
    expect(bob.tacklesInterceptions).toBe(1);
    expect(bob.turnovers).toBe(1);
    expect(bob.xg).toBeNull();
  });

  it('counts aerials and counterpressures by the season rules, and only for the right events', () => {
    const live = [
      frame(1, { type: 'Pass', aerial_won: true }),
      frame(2, { type: 'Duel', outcome: 'Lost', aerial_lost: true }),
      frame(3, { type: 'Pressure', counterpress: true }),
      frame(4, { type: 'Pressure', counterpress: false }),
      // A counterpress flag on a Duel is not a counterpressure.
      frame(5, { type: 'Duel', counterpress: true }),
      // Penalty shoot-out events are left out, as in every full-time stat.
      frame(6, { type: 'Pressure', counterpress: true, aerial_won: true }, { period: 5 }),
    ];
    const ann = totalsByPlayer(live).get(10)!;
    expect(ann.aerialsWon).toBe(1);
    expect(ann.aerialsLost).toBe(1);
    expect(ann.counterpressures).toBe(1);
    const liveRow = liveRows(match, live, 30).find((r) => r.playerId === 10)!;
    expect(liveRow).toMatchObject({ aerialsWon: 1, aerialsLost: 1, counterpressures: 1 });
    // At the last frame the live count matches what the API reports for the same events.
    const [final] = finalRows(match, [
      {
        player_id: 10,
        team_id: 2,
        aerials_won: 1,
        aerials_lost: 1,
        counterpressures: 1,
      } as MatchPlayerStats,
    ]);
    expect([final!.aerialsWon, final!.aerialsLost, final!.counterpressures]).toEqual([
      liveRow.aerialsWon,
      liveRow.aerialsLost,
      liveRow.counterpressures,
    ]);
  });

  it('is correct for any slice of the frames, so pausing or scrubbing cannot lose a figure', () => {
    expect(totalsByPlayer(frames.slice(0, 2)).get(10)!.passes).toBe(2);
    expect(totalsByPlayer(frames.slice(0, 3)).get(10)!.goals).toBe(0);
    expect(totalsByPlayer(frames.slice(0, 4)).get(10)!.goals).toBe(1);
    expect(totalsByPlayer([]).size).toBe(0);
  });
});

describe('liveRating', () => {
  it('has no rating under 10 minutes and starts at 6.0 otherwise', () => {
    const none = totalsByPlayer([]).get(10) ?? {
      events: 0,
      touches: 0,
      passes: 0,
      passesCompleted: 0,
      shots: 0,
      goals: 0,
      assists: 0,
      xg: null,
      xa: null,
      xt: null,
      tacklesInterceptions: 0,
      turnovers: 0,
      aerialsWon: 0,
      aerialsLost: 0,
      counterpressures: 0,
    };
    expect(liveRating(none, 'ST', 9).rating).toBeNull();
    expect(liveRating(none, 'ST', 10).rating).toBe(6);
  });

  it('adds weighted goals and xG for a striker, and the parts add up to the rating', () => {
    const ann = totalsByPlayer(frames).get(10)!;
    const { rating, parts } = liveRating(ann, 'ST', 90);
    // 6.00 + goal 1.00 + xG 0.4 * 1.1 = 0.44 + xT 0.02 * 2.5 = 0.05 = 7.49
    expect(rating).toBe(7.49);
    expect(Math.round(parts.reduce((s, p) => s + p.value, 0) * 100) / 100).toBe(rating);
  });
});

describe('minutesOnPitch and liveRows', () => {
  it('runs a starter from kick-off, a substitute from his minute, and stops a player who went off', () => {
    expect(minutesOnPitch(match, 10, 30)).toBe(30);
    expect(minutesOnPitch(match, 12, 60)).toBe(0);
    expect(minutesOnPitch(match, 12, 85)).toBe(15);
    expect(minutesOnPitch(match, 11, 85)).toBe(70);
  });

  it('builds a row for every line-up player, with names and sides', () => {
    const rows = liveRows(match, frames, 30);
    expect(rows.map((r) => [r.name, r.side])).toEqual([
      ['Ann', 'home'],
      ['Cat', 'home'],
      ['Sub', 'home'],
      ['Bob', 'away'],
    ]);
    expect(rows.find((r) => r.playerId === 12)?.rating).toBeNull();
    expect(rows.find((r) => r.playerId === 10)?.goals).toBe(1);
    // No model applied (frames carry no xG): n/a. With it applied: a quiet player has 0.
    expect(rows.find((r) => r.playerId === 20)?.xg).toBeNull();
    const modelled = liveRows(match, [frame(1, {}, { xg: { home: 0, away: 0 } })], 30);
    expect(modelled.find((r) => r.playerId === 20)?.xg).toBe(0);
  });
});

describe('finalRows and sanitiseFollow', () => {
  it('maps the API full-time players to rows on the right side', () => {
    const p = {
      player_id: 10,
      name: 'Ann Legal',
      nickname: 'Ann',
      team_id: 2,
      position_group: 'ST',
      minutes: 90,
      started: true,
      goals: 2,
      assists: 0,
      shots: 3,
      xg: 1.2,
      xa: null,
      key_passes: 0,
      passes: 20,
      pass_pct: 80,
      progressive_passes: 1,
      touches: 40,
      dribbles: 0,
      tackles_interceptions: 1,
      aerials_won: 4,
      aerials_lost: 2,
      counterpressures: 7,
      xt: 0.1,
      yellow_cards: 1,
      red_cards: 0,
      rating: 8.1,
      rating_parts: [{ label: 'Starting point', value: 6 }],
    } as MatchPlayerStats;
    const [row] = finalRows(match, [p]);
    expect(row).toMatchObject({
      name: 'Ann',
      side: 'away',
      goals: 2,
      rating: 8.1,
      final: true,
      yellow: 1,
      aerialsWon: 4,
      aerialsLost: 2,
      counterpressures: 7,
    });
  });

  it('keeps at most 5 distinct followed players that are in the match', () => {
    const valid = new Set([1, 2, 3, 4, 5, 6, 7]);
    expect(sanitiseFollow([1, 1, 2, 99, 3, 4, 5, 6, 7], valid)).toEqual([1, 2, 3, 4, 5]);
    expect(sanitiseFollow(null, valid)).toEqual([]);
  });
});
