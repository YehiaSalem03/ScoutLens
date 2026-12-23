import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { registerHomeStarter } from '@/components/tour/tour-store';
import { CommandPalette } from './CommandPalette';
import { RECENTS_KEY } from './recents';

const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
  usePathname: () => '/players/7',
}));
const searchPlayers = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api', async (orig: () => Promise<Record<string, unknown>>) => ({
  ...(await orig()),
  fetchPlayerSearch: searchPlayers,
  fetchLeagueTable: () =>
    Promise.resolve({
      comp_season: '2/27',
      rows: [
        { team_id: 901, name: 'Leicester City', pts: 81 },
        { team_id: 903, name: 'Manchester City', pts: 66 },
        { team_id: 904, name: 'Manchester United', pts: 66 },
        { team_id: 905, name: 'Tottenham Hotspur', pts: 70 },
      ],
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

const fold = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const PLAYERS = [
  { player_id: 7, name: 'Jamie Vardy', team_name: 'Leicester City' },
  { player_id: 8, name: 'Harry Kane', team_name: 'Tottenham Hotspur' },
  { player_id: 9, name: 'N’Golo Kanté', team_name: 'Leicester City' },
].map((p) => ({ ...p, nickname: null, comp_season: '2/27', position_group: 'ST' }));

/** The search as the API does it: the text is a fragment of the name (or, here, of the team). */
function answer({ q }: { q: string }) {
  return Promise.resolve({
    items: PLAYERS.filter((p) => fold(`${p.name} ${p.team_name}`).includes(fold(q))),
  });
}

function palette(client: QueryClient, isOpen: boolean, onOpenChange: (open: boolean) => void) {
  return (
    <QueryClientProvider client={client}>
      <CommandPalette open={isOpen} onOpenChange={onOpenChange} onShowShortcuts={vi.fn()} />
    </QueryClientProvider>
  );
}

function open(onOpenChange = vi.fn()) {
  return render(palette(new QueryClient(), true, onOpenChange));
}

/** Holds every player search until the test answers or fails it, so timing decides nothing. */
function holdSearches() {
  const held: { q: string; answer: (ids?: number[]) => void; fail: () => void }[] = [];
  searchPlayers.mockImplementation(
    (params: { q: string }) =>
      new Promise((resolve, reject) => {
        held.push({
          q: params.q,
          // `ids` stands for a page that did not reach everyone who matches.
          answer: (ids) =>
            resolve(
              ids ? { items: PLAYERS.filter((p) => ids.includes(p.player_id)) } : answer(params),
            ),
          fail: () => reject(new Error('down')),
        });
      }),
  );
  /** The latest search for `q`, once it has been sent. */
  return async (q: string) => {
    await waitFor(() => expect(held.map((h) => h.q)).toContain(q));
    return held.filter((h) => h.q === q).at(-1)!;
  };
}

const optionsIn = (group: string) =>
  within(screen.getByRole('group', { name: group }))
    .getAllByRole('option')
    .map((o) => o.textContent);

beforeEach(() => {
  searchPlayers.mockReset().mockImplementation(answer);
  push.mockClear();
  localStorage.clear();
});

describe('CommandPalette', () => {
  it('lists pages and actions before anything is typed', () => {
    open();
    expect(
      within(screen.getByRole('group', { name: 'Pages' })).getAllByRole('option'),
    ).toHaveLength(8);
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

describe('CommandPalette while a player search is pending', () => {
  it('never opens a player left over from the text before', async () => {
    const user = userEvent.setup();
    const search = holdSearches();
    open();
    const box = screen.getByRole('combobox');
    await user.type(box, 'kan');
    (await search('kan')).answer([8]);
    await screen.findByRole('option', { name: /Harry Kane/ });
    await user.type(box, 'te{Enter}');
    expect(push).not.toHaveBeenCalled();
    expect(screen.queryByRole('option', { name: /Harry Kane/ })).toBeNull();
    (await search('kante')).answer();
    await waitFor(() => expect(push).toHaveBeenCalledWith('/players/9?comp=2%2F27'));
    expect(push).toHaveBeenCalledTimes(1);
  });

  it('keeps listing the old players that still match while the next search runs', async () => {
    const user = userEvent.setup();
    const search = holdSearches();
    open();
    const box = screen.getByRole('combobox');
    await user.type(box, 'kan');
    (await search('kan')).answer();
    await screen.findByRole('option', { name: /Harry Kane/ });
    await user.type(box, 'e');
    expect(screen.getByRole('option', { name: /Harry Kane/ })).toBeVisible();
    expect(screen.queryByRole('option', { name: /Kanté/ })).toBeNull();
  });

  it.each([
    ['more typing', 'x{Backspace}'],
    ['an arrow key', '{ArrowDown}'],
  ])('forgets a waiting Enter after %s', async (_, keys) => {
    const user = userEvent.setup();
    const search = holdSearches();
    open();
    await user.type(screen.getByRole('combobox'), 'kante{Enter}');
    await user.keyboard(keys);
    await new Promise((resolve) => setTimeout(resolve, 300));
    (await search('kante')).answer();
    expect(await screen.findByRole('option', { name: /Kanté/ })).toBeVisible();
    expect(push).not.toHaveBeenCalled();
  });

  it('forgets a waiting Enter when the search fails', async () => {
    const user = userEvent.setup();
    const search = holdSearches();
    open();
    await user.type(screen.getByRole('combobox'), 'kante{Enter}');
    (await search('kante')).fail();
    expect(await screen.findByText('Players could not be searched. Try again.')).toBeVisible();
    expect(push).not.toHaveBeenCalled();
  });

  it('forgets a waiting Enter when the palette closes', async () => {
    const user = userEvent.setup();
    const search = holdSearches();
    const client = new QueryClient();
    const view = render(palette(client, true, vi.fn()));
    await user.type(screen.getByRole('combobox'), 'kante{Enter}');
    const held = await search('kante');
    view.rerender(palette(client, false, vi.fn()));
    held.answer();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(push).not.toHaveBeenCalled();
  });
});

describe('CommandPalette matching', () => {
  async function type(text: string) {
    const user = userEvent.setup();
    open();
    await user.type(screen.getByRole('combobox'), text);
  }

  it.each(['leicester chelsea', 'chelsea v leicester', 'Chelsea vs Leicester'])(
    'finds a match by both teams: "%s"',
    async (text) => {
      await type(text);
      expect(await screen.findByRole('option', { name: /Leicester City v Chelsea/ })).toBeVisible();
    },
  );

  it('matches every word of "man city" and lists teams before matches', async () => {
    await type('man city');
    await screen.findByRole('group', { name: 'Teams' });
    expect(optionsIn('Teams')).toEqual([expect.stringContaining('Manchester City')]);
  });

  it('puts the Teams group above the Matches group', async () => {
    await type('leicester');
    await screen.findByRole('group', { name: 'Matches' });
    const names = screen.getAllByRole('group').map((g) => g.getAttribute('aria-label'));
    expect(names.indexOf('Teams')).toBeLessThan(names.indexOf('Matches'));
  });

  it.each([
    ['man utd', 'Manchester United'],
    ['spurs', 'Tottenham Hotspur'],
  ])('knows that "%s" is %s', async (text, team) => {
    await type(text);
    await screen.findByRole('group', { name: 'Teams' });
    expect(optionsIn('Teams')).toEqual([expect.stringContaining(team)]);
  });

  it('sends the player search the text as typed', async () => {
    await type('Chelsea v Leicester');
    await waitFor(() =>
      expect(searchPlayers).toHaveBeenCalledWith(
        expect.objectContaining({ q: 'Chelsea v Leicester' }),
      ),
    );
  });

  it.each([
    ['theme', 'Actions', 'Switch between light and dark'],
    ['dark mode', 'Actions', 'Switch between light and dark'],
    ['light mode', 'Actions', 'Switch between light and dark'],
    ['chat', 'Actions', 'Ask Scout Desk'],
    ['ai', 'Actions', 'Ask Scout Desk'],
    ['question', 'Actions', 'Ask Scout Desk'],
    ['help', 'Actions', 'Show keyboard shortcuts'],
    ['keyboard', 'Actions', 'Show keyboard shortcuts'],
    ['home', 'Pages', 'Players'],
  ])('finds "%s" among the %s', async (text, group, label) => {
    await type(text);
    expect(
      within(screen.getByRole('group', { name: group })).getByRole('option', {
        name: new RegExp(label),
      }),
    ).toBeVisible();
  });
});

// jsdom applies no stylesheet, so the phone layout is checked by its classes; e2e measures it.
describe('CommandPalette layout', () => {
  it('writes match dates in words and keeps the hint when typing nothing', async () => {
    const user = userEvent.setup();
    open();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Type at least 2 letters to find players.',
    );
    await user.type(screen.getByRole('combobox'), 'chelsea');
    expect(await screen.findByText('1-3 · 7 May 2016')).toBeVisible();
  });

  it('stacks rows on a phone and hides the key hints there', () => {
    open();
    const row = screen.getByRole('option', { name: /Teams/ });
    expect(row).toHaveClass('flex-col', 'min-h-11', 'sm:flex-row');
    expect(within(row).getByText('G T')).toHaveClass('hidden', 'sm:block');
    expect(screen.getByText('?')).toHaveClass('hidden', 'sm:block');
    expect(screen.getByRole('listbox')).toHaveClass('max-h-[min(26rem,55svh)]');
  });

  it('shows a result hint on a phone', async () => {
    const user = userEvent.setup();
    open();
    await user.type(screen.getByRole('combobox'), 'chelsea');
    const hint = await screen.findByText('1-3 · 7 May 2016');
    expect(hint).not.toHaveClass('hidden');
    expect(hint).toHaveClass('break-words', 'sm:truncate');
  });
});

describe('CommandPalette tour entry', () => {
  it('leads the actions, and starts from Home or goes there', async () => {
    push.mockClear();
    const user = userEvent.setup();
    const entry = () =>
      within(screen.getByRole('group', { name: 'Actions' })).getAllByRole('option')[0]!;

    const away = open();
    expect(entry()).toHaveTextContent('Take the 60-second tour');
    await user.click(entry());
    expect(push).toHaveBeenCalledWith('/?tour=1');
    away.unmount();

    push.mockClear();
    const start = vi.fn();
    const off = registerHomeStarter(start);
    open();
    await user.type(screen.getByRole('combobox'), 'demo');
    await user.click(entry());
    expect(start).toHaveBeenCalledOnce();
    expect(push).not.toHaveBeenCalled();
    off();
  });
});
