import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CommandPalette } from './CommandPalette';
import { RECENTS_KEY } from './recents';

const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
  usePathname: () => '/players/7',
}));
vi.mock('@/lib/api', async (orig: () => Promise<Record<string, unknown>>) => ({
  ...(await orig()),
  fetchPlayerSearch: ({ q }: { q: string }) =>
    Promise.resolve({
      items: [
        {
          player_id: 7,
          name: 'Jamie Vardy',
          nickname: null,
          comp_season: '2/27',
          team_name: 'Leicester City',
          position_group: 'ST',
        },
      ].filter((p) => `${p.name} ${p.team_name}`.toLowerCase().includes(q.toLowerCase())),
    }),
  fetchLeagueTable: () =>
    Promise.resolve({
      comp_season: '2/27',
      rows: [{ team_id: 901, name: 'Leicester City', pts: 81 }],
    }),
  fetchMatches: () =>
    Promise.resolve([
      {
        match_id: 55,
        comp_season: '2/27',
        match_date: '2016-05-07',
        home: { team_id: 901, name: 'Leicester City' },
        away: { team_id: 902, name: 'Chelsea' },
        home_score: 1,
        away_score: 3,
      },
    ]),
}));

function open(onOpenChange = vi.fn()) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <CommandPalette open onOpenChange={onOpenChange} onShowShortcuts={vi.fn()} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  push.mockClear();
  localStorage.clear();
});

describe('CommandPalette', () => {
  it('lists pages and actions before anything is typed', () => {
    open();
    expect(
      within(screen.getByRole('group', { name: 'Pages' })).getAllByRole('option'),
    ).toHaveLength(7);
    const actions = within(screen.getByRole('group', { name: 'Actions' }));
    expect(actions.getByRole('option', { name: /Switch between light and dark/ })).toBeVisible();
    expect(actions.getByRole('option', { name: /Compare this player/ })).toBeVisible();
    expect(screen.queryByRole('group', { name: 'Recent' })).toBeNull();
  });

  it('groups players, teams and matches for one query', async () => {
    const user = userEvent.setup();
    open();
    await user.type(screen.getByRole('combobox'), 'Leic');
    expect(await screen.findByRole('group', { name: 'Teams' })).toBeVisible();
    expect(
      within(screen.getByRole('group', { name: 'Teams' })).getByRole('option', {
        name: /Leicester City/,
      }),
    ).toBeVisible();
    expect(
      within(await screen.findByRole('group', { name: 'Matches' })).getByRole('option', {
        name: /Leicester City v Chelsea/,
      }),
    ).toBeVisible();
    expect(await screen.findByRole('group', { name: 'Players' })).toBeVisible();
  });

  it('opens a result with Enter, remembers it and offers it as a recent next time', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    const first = open(onOpenChange);
    await user.type(screen.getByRole('combobox'), 'Leic');
    await screen.findByRole('group', { name: 'Teams' });
    await user.keyboard('{Enter}');
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(push).toHaveBeenCalledWith('/teams/901?comp=2%2F27');
    await waitFor(() => expect(localStorage.getItem(RECENTS_KEY)).toContain('Leicester City'));
    first.unmount();
    open();
    expect(
      within(screen.getByRole('group', { name: 'Recent' })).getByRole('option', {
        name: /Leicester City/,
      }),
    ).toBeVisible();
  });

  it('moves with the arrow keys and says when nothing matches', async () => {
    const user = userEvent.setup();
    open();
    const box = screen.getByRole('combobox');
    const first = box.getAttribute('aria-activedescendant');
    await user.keyboard('{ArrowDown}');
    expect(box.getAttribute('aria-activedescendant')).not.toBe(first);
    await user.type(box, 'zzzz');
    expect(await screen.findByText('Nothing matches "zzzz".')).toBeVisible();
  });
});
