import { afterEach, describe, expect, it, vi } from 'vitest';
import { shotRadius } from '@/components/pitch/ShotMap';
import { makeCard, makeRow } from '@/test/factories';
import { loadHomePreview, previewShotRadius } from './home';

const fetchLeagueTable = vi.fn();
const fetchPlayerSearch = vi.fn();
const fetchPitchCard = vi.fn();
vi.mock('@/lib/api', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  fetchLeagueTable: () => fetchLeagueTable(),
  fetchPlayerSearch: () => fetchPlayerSearch(),
  fetchPitchCard: (id: number, kind: string) => fetchPitchCard(id, kind),
}));
afterEach(() => vi.resetAllMocks());

const table = {
  competition_name: 'Premier League',
  season_name: '2015/2016',
  rows: [{ team_id: 1, name: 'Synthetic FC', pts: 60, xpts: 50, points_left: -10 }],
};

const shot = (cls: string, penalty: boolean) => ({
  x: 108,
  y: 40,
  xg: 0.25,
  outcome: cls === 'goal' ? 'Goal' : 'Saved',
  cls,
  is_penalty: penalty,
  minute: 10,
});

/** A player with two non-penalty shots (one scored) and a penalty, which is left out. */
function answer() {
  fetchLeagueTable.mockResolvedValue(table);
  fetchPlayerSearch.mockResolvedValue({ items: [makeRow(9, 'Sam Striker')] });
  fetchPitchCard.mockImplementation(async (_id: number, kind: string) =>
    makeCard({
      id: kind,
      rows: kind === 'shots' ? [shot('goal', false), shot('saved', false), shot('goal', true)] : [],
    }),
  );
}

const down = () => Promise.reject(new Error('down'));

describe('loadHomePreview', () => {
  it('reads the headline, the competition and the top scorer’s non-penalty shots', async () => {
    answer();
    const p = await loadHomePreview();
    expect(p?.headline).toBe('Synthetic FC beat their chances by 10.0 points');
    expect(p?.comp).toBe('Premier League 2015/2016');
    expect(p?.scorer?.name).toBe('Sam Striker');
    expect(p?.scorer?.hero).toMatchObject({ goals: 1, npxg: 0.5 });
  });

  it('keeps the headline over an empty pitch when the shots are missing', async () => {
    answer();
    fetchPitchCard.mockImplementation(down);
    expect((await loadHomePreview())?.scorer).toBeNull();
    fetchPitchCard.mockImplementation(async () => makeCard({ has_data: false }));
    const p = await loadHomePreview();
    expect(p?.scorer).toBeNull();
    expect(p?.headline).toContain('Synthetic FC');
  });

  it('keeps the pitch under Home’s own fallback title when there is no league story', async () => {
    answer();
    fetchLeagueTable.mockResolvedValue({ ...table, rows: [] });
    const p = await loadHomePreview();
    expect(p?.headline).toBe('Open football data, read like a scout');
    expect(p?.scorer).not.toBeNull();
  });

  it('is null with neither story nor shots, or without the API, so og.png is served', async () => {
    fetchLeagueTable.mockResolvedValue(null);
    fetchPlayerSearch.mockResolvedValue({ items: [] });
    expect(await loadHomePreview()).toBeNull();
    fetchLeagueTable.mockImplementation(down);
    fetchPlayerSearch.mockImplementation(down);
    expect(await loadHomePreview()).toBeNull();
  });
});

describe('previewShotRadius', () => {
  it('sizes a shot as the pages do', () => {
    for (const xg of [null, 0, 0.01, 0.2, 0.76, 1]) {
      expect(previewShotRadius(xg)).toBe(shotRadius(xg));
    }
  });
});
