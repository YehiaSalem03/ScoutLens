import { describe, expect, it } from 'vitest';
import type { Card } from '@scoutlens/shared';
import { buildReportSummary } from './report.summary';
import type { PlayerHeader } from './players.schemas';

const header = {
  player_id: 1,
  name: 'Test Striker',
  comp_season: '9001_1',
  competition_name: 'Synthetic League',
  season_name: '2015/2016',
  team_name: 'Alpha FC',
  position_group: 'ST',
  minutes: 1234.4,
  matches: 15,
} as PlayerHeader;

const card = (kpis: Record<string, unknown>[], empty_reason: string | null = null) =>
  ({ kpis, empty_reason }) as unknown as Card;

describe('buildReportSummary', () => {
  it('copies strengths and weaknesses from the highlights card, rounded', () => {
    const s = buildReportSummary(
      header,
      card([
        { label: 'Non-penalty xG', percentile: 91.4, direction: 'strength' },
        { label: 'Pressures', percentile: 12.2, direction: 'weakness' },
      ]),
    );
    expect(s[0]).toBe(
      'Test Striker is a striker for Alpha FC in Synthetic League 2015/2016, with 1234 minutes in 15 matches.',
    );
    expect(s[1]).toBe('Strengths against the position group: non-penalty xG (91st percentile).');
    expect(s[2]).toBe('Weaknesses against the position group: pressures (12th percentile).');
  });

  it('uses the right article and keeps metric casing', () => {
    const s = buildReportSummary(
      { ...header, position_group: 'AM_W' },
      card([{ label: 'Expected assists (xA)', percentile: 80, direction: 'strength' }]),
    );
    expect(s[0]).toContain('is an attacking midfielder or winger for');
    expect(s[1]).toBe(
      'Strengths against the position group: expected assists (xA) (80th percentile).',
    );
  });

  it('states the card reason when there is nothing to praise or blame, and survives a missing card', () => {
    expect(buildReportSummary(header, card([], 'Pool too small.'))[1]).toBe('Pool too small.');
    expect(
      buildReportSummary({ ...header, position_group: null, team_name: null }, null),
    ).toHaveLength(2);
  });
});
