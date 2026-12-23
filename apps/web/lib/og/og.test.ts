import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { MatchDetail, MatchStats, PlayerHeader, TeamHeader, LeagueRow } from '@/lib/api';
import { makeCard } from '@/test/factories';
import { previewMetadata } from './metadata';
import { buildMatchPreview, buildPlayerPreview, buildTeamPreview, readRadar } from './preview-data';
import { nameSize } from './images';
import { OG_COLORS, OG_SIZE, OG_TOKENS } from './theme';

describe('preview colours', () => {
  const css = readFileSync(resolve(__dirname, '../../app/theme.css'), 'utf8');
  // Every dark block: the colours and, further down, the night surface.
  const dark = [...css.matchAll(/:root\.dark:not\(\.print\)\s*\{([^}]*)\}/g)]
    .map((m) => m[1])
    .join('\n');

  it('are the dark board tokens of theme.css', () => {
    for (const [key, token] of Object.entries(OG_TOKENS)) {
      const hit = new RegExp(`${token}:\\s*(#[0-9a-fA-F]{6})`).exec(dark);
      expect(hit?.[1]?.toLowerCase(), token).toBe(OG_COLORS[key as keyof typeof OG_COLORS]);
    }
  });

  it('are 1200 x 630', () => {
    expect(OG_SIZE).toEqual({ width: 1200, height: 630 });
  });
});

const header = {
  player_id: 7,
  name: 'Riyad Mahrez',
  nickname: null,
  comp_season: '2_27',
  competition_name: 'Premier League',
  season_name: '2015/2016',
  team_name: 'Leicester City',
  position_group: 'AM_W',
} as unknown as PlayerHeader;

function shotsCard(goals: number, shots: number) {
  return makeCard({
    id: 'shots',
    rows: Array.from({ length: shots }, (_, i) => ({
      x: 100,
      y: 40,
      xg: 0.2,
      outcome: i < goals ? 'Goal' : 'Saved',
      cls: i < goals ? 'goal' : 'saved',
      penalty: false,
      minute: 10,
    })),
  });
}

describe('buildPlayerPreview', () => {
  it('titles the page with the name and describes it with the identity and the finding', () => {
    const highlights = makeCard({ id: 'highlights', insight: 'Strong on chance creation.' });
    const p = buildPlayerPreview(header, null, null, highlights);
    expect(p.title).toBe('Riyad Mahrez · ScoutLens');
    expect(p.description).toContain('Riyad Mahrez');
    expect(p.description).toContain('Leicester City');
    expect(p.description).toContain('Strong on chance creation.');
    expect(p.finding).toBe('Strong on chance creation.');
  });

  it('prefers the shot finding the profile hero shows', () => {
    const p = buildPlayerPreview(
      header,
      null,
      shotsCard(1, 3),
      makeCard({ id: 'highlights', insight: 'x' }),
    );
    expect(p.finding).toMatch(/non-penalty goal/);
  });

  it('still describes a player with no finding', () => {
    const p = buildPlayerPreview(header, null, null, null);
    expect(p.finding).toBeNull();
    expect(p.description).toContain('Premier League 2015/2016');
  });

  it('prefers the nickname', () => {
    const p = buildPlayerPreview({ ...header, nickname: 'Mahrez' }, null, null, null);
    expect(p.name).toBe('Mahrez');
  });
});

describe('readRadar', () => {
  it('reads the axes and percentiles, a missing value as null', () => {
    const card = makeCard({
      type: 'radar',
      labels: ['A', 'B', 'C'],
      series: [{ name: 'P', values: [10, null, 90] }],
    });
    expect(readRadar(card)).toEqual({ axes: ['A', 'B', 'C'], values: [10, null, 90] });
  });

  it('is null without a card, without data, or with fewer than three axes', () => {
    expect(readRadar(null)).toBeNull();
    expect(readRadar(makeCard({ has_data: false }))).toBeNull();
    expect(
      readRadar(makeCard({ labels: ['A', 'B'], series: [{ name: 'P', values: [1, 2] }] })),
    ).toBeNull();
  });
});

describe('buildTeamPreview', () => {
  const team = {
    name: 'Leicester City',
    comp_season: '2_27',
    competition_name: 'Premier League',
    season_name: '2015/2016',
    rank: 1,
    teams: 20,
  } as unknown as TeamHeader;
  const row = {
    team_id: 22,
    pts: 81,
    xpts: 65.8,
    style_ranks: { xpts: 4 },
  } as unknown as LeagueRow;

  it('uses the points-against-xPts sentence the team page shows', () => {
    const t = buildTeamPreview(team, row, 20);
    expect(t.sentence).toBe('81 points from chances worth 65.8 xPts; 4th of 20 by xPts.');
    expect(t.description).toContain(t.sentence ?? '');
    expect(t.figures).toEqual({ pts: 81, xpts: 65.8 });
    expect(t.rankLine).toBe('1st of 20');
  });

  it('degrades to the identity when the league table has no row', () => {
    const t = buildTeamPreview(team, null, 20);
    expect(t.figures).toBeNull();
    expect(t.description).toContain('Leicester City');
  });
});

describe('buildMatchPreview', () => {
  const match = {
    comp_season: '2_27',
    match_date: '2016-05-17',
    stage: 'Regular Season',
    match_week: 38,
    home: { team_id: 1, name: 'Alpha' },
    away: { team_id: 2, name: 'Beta' },
    home_score: 2,
    away_score: 1,
    competition_name: 'Premier League',
    season_name: '2015/2016',
  } as unknown as MatchDetail;
  const stats = { teams: { home: { xg: 1.84 }, away: { xg: 0.9 } } } as unknown as MatchStats;

  it('carries the score and the xG', () => {
    const m = buildMatchPreview(match, stats);
    expect(m.title).toBe('Alpha v Beta · ScoutLens');
    expect(m.score).toEqual({ home: 2, away: 1 });
    expect(m.xg).toEqual({ home: 1.84, away: 0.9 });
    expect(m.description).toContain('Expected goals 1.8 to 0.9.');
  });

  it('leaves xG out when the stats are missing', () => {
    const m = buildMatchPreview(match, null);
    expect(m.xg).toBeNull();
    expect(m.description).not.toContain('Expected goals');
  });
});

describe('previewMetadata', () => {
  it('sets a large-image Twitter card and the same text for Open Graph', () => {
    const meta = previewMetadata({ title: 'T · ScoutLens', description: 'D' });
    expect(meta.title).toBe('T · ScoutLens');
    expect(meta.twitter).toMatchObject({ card: 'summary_large_image', title: 'T · ScoutLens' });
    expect(meta.openGraph).toMatchObject({ title: 'T · ScoutLens', description: 'D' });
  });
});

describe('nameSize', () => {
  it('steps long names down', () => {
    expect(nameSize('Short')).toBe(72);
    expect(nameSize('A fairly long player name')).toBeLessThan(72);
    expect(nameSize('An extraordinarily long player name here')).toBeLessThan(
      nameSize('A fairly long player name'),
    );
  });
});
