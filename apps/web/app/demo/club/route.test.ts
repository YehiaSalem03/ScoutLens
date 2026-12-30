// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from './route';

const clubCard = vi.hoisted(() => vi.fn());
vi.mock('@/lib/demo/club', () => ({ clubCard }));

const get = (query: string) => GET(new Request(`http://localhost/demo/club${query}`));

beforeEach(() => {
  clubCard.mockReset();
  clubCard.mockImplementation((id: number) =>
    Promise.resolve(id === 22 ? { teamId: 22, name: 'Town' } : null),
  );
});

describe('/demo/club', () => {
  it('gives a club of the league', async () => {
    const res = await get('?id=22');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ teamId: 22, name: 'Town' });
  });

  it('is 404 for a team that is not in the league', async () => {
    expect((await get('?id=999')).status).toBe(404);
  });

  it('is 404 without asking for anything that is not an id', async () => {
    for (const query of ['', '?id=', '?id=abc', '?id=2.5', '?id=-1', '?id=022', '?id=1e3'])
      expect((await get(query)).status).toBe(404);
    expect(clubCard).not.toHaveBeenCalled();
  });

  it('is 503 when the data does not answer', async () => {
    clubCard.mockRejectedValue(new Error('down'));
    expect((await get('?id=22')).status).toBe(503);
  });
});
