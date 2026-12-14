import { render, screen, within } from '@testing-library/react';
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
    <NuqsTestingAdapter>
      <AppShell meta={m}>
        <p>page body</p>
      </AppShell>
    </NuqsTestingAdapter>,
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
  it('lists every screen in the sidebar and keeps the data version in the footer', () => {
    renderShell(meta);
    const nav = screen.getByRole('navigation', { name: 'Primary' });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((a) => a.textContent),
    ).toEqual(['Players', 'Teams', 'Compare', 'Shortlist', 'Squad lab', 'Replay']);
    expect(within(screen.getByRole('contentinfo')).getByText('Data abc123')).toBeInTheDocument();
    expect(within(screen.getByRole('banner')).queryByText('Data abc123')).not.toBeInTheDocument();
  });

  it('opens the menu drawer, then closes it with Escape', async () => {
    const user = userEvent.setup();
    renderShell(meta);
    expect(screen.queryByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Open menu' }));
    const drawer = screen.getByRole('dialog', { name: 'Menu' });
    expect(within(drawer).getByRole('link', { name: 'Teams' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument();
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
    await user.type(screen.getByRole('combobox', { name: 'Player name' }), 'Var');
    expect(await screen.findByRole('option', { name: /Jamie Vardy/ })).toBeInTheDocument();
    await user.keyboard('{Enter}');
    expect(push).toHaveBeenCalledWith('/players/7?comp=2%2F27');
  });
});
