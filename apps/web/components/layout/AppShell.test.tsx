import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NuqsTestingAdapter } from 'nuqs/adapters/testing';
import { describe, expect, it, vi } from 'vitest';
import type { Meta } from '@/lib/api';
import { AppShell } from './AppShell';

const push = vi.hoisted(() => vi.fn());
const searchSpy = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }), usePathname: () => '/teams' }));
vi.mock('@/lib/api', async (orig: () => Promise<Record<string, unknown>>) => ({
  ...(await orig()),
  fetchPlayerSearch: searchSpy,
  fetchLeagueTable: () => Promise.resolve(null),
  fetchMatches: () => Promise.resolve([]),
  fetchAiStatus: () => Promise.reject(new Error('offline')),
}));

const meta = {
  data_version: 'abc123',
  competitions: [
    { comp_season: '2/27', competition: 'Premier League', season: '2015/2016' },
    { comp_season: '11/27', competition: 'La Liga', season: '2015/2016' },
  ],
  attribution: {
    text: 'StatsBomb Open Data',
    url: 'https://github.com/statsbomb/open-data',
    logo_required: true,
  },
} as unknown as Meta;

function renderShell(m: Meta | null) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <NuqsTestingAdapter>
        <AppShell meta={m}>
          <p>page body</p>
        </AppShell>
      </NuqsTestingAdapter>
    </QueryClientProvider>,
  );
}

describe('AppShell', () => {
  it('has a competition switcher, the StatsBomb logo and the attribution link', () => {
    renderShell(meta);
    const switcher = screen.getByRole('combobox', { name: 'Competition and season' });
    expect(within(switcher).getAllByRole('option')).toHaveLength(3);
    expect(screen.getByRole('img', { name: 'StatsBomb' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Data provided by StatsBomb' })).toHaveAttribute(
      'href',
      'https://github.com/statsbomb/open-data',
    );
    expect(screen.getByText('page body')).toBeInTheDocument();
  });

  it('degrades to a banner when /meta is unavailable', () => {
    renderShell(null);
    expect(screen.getByRole('alert')).toHaveTextContent('data service is not responding');
    expect(screen.getByRole('img', { name: 'StatsBomb' })).toBeInTheDocument();
  });
});

describe('AppShell polish', () => {
  it('says "Data provided by StatsBomb" once and shows a single competition as a label', () => {
    const one = { ...meta, competitions: [meta.competitions[0]!] } as unknown as Meta;
    const text =
      renderShell({
        ...one,
        attribution: { ...one.attribution, text: 'Data provided by StatsBomb' },
      } as Meta).container.textContent ?? '';
    expect(text.match(/provided by/gi)).toHaveLength(1);
    expect(
      screen.queryByRole('combobox', { name: 'Competition and season' }),
    ).not.toBeInTheDocument();
    expect(screen.getByText('Premier League 2015/2016')).toBeInTheDocument();
  });
});

describe('AppShell navigation', () => {
  it('lists every screen in the top bar and keeps the data version in the footer', () => {
    renderShell(meta);
    const nav = screen.getByRole('navigation', { name: 'Primary' });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((a) => a.textContent),
    ).toEqual([
      'Players',
      'Teams',
      'Matches',
      'Compare',
      'Shortlist',
      'Squad lab',
      'Case study',
      'How it works',
    ]);
    expect(within(screen.getByRole('contentinfo')).getByText('Data abc123')).toBeInTheDocument();
    expect(within(screen.getByRole('banner')).queryByText('Data abc123')).not.toBeInTheDocument();
  });

  it('opens the menu sheet, gives focus back, then closes it with Escape', async () => {
    const user = userEvent.setup();
    renderShell(meta);
    expect(screen.queryByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument();
    const button = screen.getByRole('button', { name: 'Open menu' });
    await user.click(button);
    const drawer = screen.getByRole('dialog', { name: 'Menu' });
    expect(within(drawer).getByRole('link', { name: 'Teams' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument(),
    );
    expect(button).toHaveFocus();
  });

  it('opens player search with Ctrl+K and finds a player', async () => {
    searchSpy.mockResolvedValue({
      items: [
        {
          player_id: 7,
          name: 'Jamie Vardy',
          nickname: null,
          comp_season: '2/27',
          team_name: 'Leicester',
          position_group: 'ST',
        },
      ],
    });
    const user = userEvent.setup();
    renderShell(meta);
    await user.keyboard('{Control>}k{/Control}');
    await user.type(
      await screen.findByRole('combobox', { name: 'Search players, teams, matches and pages' }),
      'Var',
    );
    expect(await screen.findByRole('option', { name: /Jamie Vardy/ })).toBeInTheDocument();
    await user.keyboard('{Enter}');
    expect(push).toHaveBeenCalledWith('/players/7?comp=2%2F27');
  });

  it('opens the same search from the top-bar button and from the slash key', async () => {
    const user = userEvent.setup();
    renderShell(meta);
    await user.click(screen.getByRole('button', { name: 'Search' }));
    expect(await screen.findByRole('dialog', { name: 'Search ScoutLens' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await user.keyboard('/');
    expect(screen.getByRole('dialog', { name: 'Search ScoutLens' })).toBeInTheDocument();
  });
});

describe('AppShell shortcuts', () => {
  it('goes to a screen with g then a letter, and shows every shortcut on ?', async () => {
    push.mockClear();
    const user = userEvent.setup();
    renderShell(meta);
    await user.keyboard('gt');
    expect(push).toHaveBeenCalledWith('/teams');
    await user.keyboard('?');
    const sheet = await screen.findByRole('dialog', { name: 'Keyboard shortcuts' });
    expect(within(sheet).getByText('Go to Squad lab')).toBeInTheDocument();
    expect(within(sheet).getAllByText('Search', { selector: 'span' })).toHaveLength(2);
  });

  it('ignores shortcut letters typed into the search field', async () => {
    push.mockClear();
    const user = userEvent.setup();
    renderShell(meta);
    await user.keyboard('/');
    await user.type(
      await screen.findByRole('combobox', { name: 'Search players, teams, matches and pages' }),
      'gt',
    );
    expect(push).not.toHaveBeenCalled();
  });

  it('keeps what is typed while the palette is still loading', async () => {
    push.mockClear();
    renderShell(meta);
    // Fired in one go, so nothing can finish loading in between.
    for (const key of ['/', 'g', 't', 'x', 'Backspace']) fireEvent.keyDown(document.body, { key });
    const box = await screen.findByRole('combobox', {
      name: 'Search players, teams, matches and pages',
    });
    expect(box).toHaveValue('gt');
    expect(push).not.toHaveBeenCalled();
  });
});
