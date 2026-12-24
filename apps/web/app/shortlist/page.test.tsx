import { describe, expect, it, vi } from 'vitest';
import type { NewEntry } from '@/lib/storage/shortlist-store';
import ShortlistPage from './page';

vi.mock('@/lib/api', () => ({
  fetchPlayerSearch: vi.fn(async () => ({
    items: [
      {
        player_id: 1,
        comp_season: '2_27',
        name: 'Arlo Benedict Stone del Valle',
        nickname: 'Arlo Stone',
        team_name: 'Northfield',
        position_group: 'ST',
        minutes: 2000,
        key_metrics: [],
      },
      {
        player_id: 2,
        comp_season: '2_27',
        name: 'Emil Featherstone',
        nickname: null,
        team_name: 'Northfield',
        position_group: 'ST',
        minutes: 1800,
        key_metrics: [],
      },
    ],
  })),
}));

describe('shortlist starters', () => {
  it('carry the name people use, with the legal name only when there is no other', async () => {
    const page = await ShortlistPage();
    const starters = (page.props as { starters: NewEntry[] }).starters;
    expect(starters.map((s) => s.name)).toEqual(['Arlo Stone', 'Emil Featherstone']);
  });
});
