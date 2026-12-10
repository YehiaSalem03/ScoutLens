import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AddToShortlist } from '@/components/profile/AddToShortlist';
import { EMPTY_SHORTLIST, parseShortlistImport } from '@/lib/storage/shortlist-schema';
import { addEntry, shortlistStore } from '@/lib/storage/shortlist-store';
import { columnKeyboardCoordinates } from './Board';
import { ExportImport } from './ExportImport';
import { ShortlistView } from './ShortlistView';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), info: vi.fn() } }));

const alpha = {
  player_id: 1,
  comp_season: '9001_1',
  name: 'Alpha Striker',
  team_name: 'Alpha FC',
  position_group: 'ST' as const,
  minutes: 900,
};
const beta = {
  player_id: 2,
  comp_season: '9001_1',
  name: 'Beta Keeper',
  team_name: 'Beta FC',
  position_group: 'GK' as const,
  minutes: 1200,
};

beforeEach(() => {
  window.localStorage.clear();
  act(() => shortlistStore.replace(EMPTY_SHORTLIST));
});
afterEach(() => vi.restoreAllMocks());

const seed = () => act(() => shortlistStore.update((d) => addEntry(addEntry(d, alpha), beta)));

describe('ShortlistView', () => {
  it('shows an empty state with a way forward', () => {
    render(<ShortlistView />);
    expect(screen.getByText('Your shortlist is empty.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Find players' })).toHaveAttribute('href', '/');
  });

  it('moves a player between stages with the Stage select and persists it', async () => {
    seed();
    render(<ShortlistView />);
    const watching = screen.getByTestId('column-watching');
    expect(within(watching).getAllByTestId('shortlist-card')).toHaveLength(2);
    const card = within(watching).getByText('Alpha Striker').closest('li') as HTMLElement;
    await userEvent.selectOptions(within(card).getByRole('combobox'), 'recommended');
    expect(
      within(screen.getByTestId('column-recommended')).getByText('Alpha Striker'),
    ).toBeInTheDocument();
    expect(
      JSON.parse(window.localStorage.getItem('scoutlens.shortlist.v1') ?? '{}').entries[0].column,
    ).toBe('recommended');
  });

  it('saves notes on blur and adds a tag with Enter', async () => {
    seed();
    render(<ShortlistView />);
    const card = screen.getByText('Alpha Striker').closest('li') as HTMLElement;
    await userEvent.type(within(card).getByLabelText('Notes'), 'Fast');
    await userEvent.tab();
    await userEvent.type(within(card).getByLabelText('Tags'), 'loan{Enter}');
    const stored = JSON.parse(window.localStorage.getItem('scoutlens.shortlist.v1') ?? '{}')
      .entries[0];
    expect(stored).toMatchObject({ notes: 'Fast', tags: ['loan'] });
  });

  it('picks a card up with the keyboard and announces it', async () => {
    seed();
    render(<ShortlistView />);
    const handle = within(
      screen.getByText('Alpha Striker').closest('li') as HTMLElement,
    ).getByTestId('drag-handle');
    handle.focus();
    await userEvent.keyboard(' ');
    expect(await screen.findByText(/Picked up Alpha Striker from Watching/)).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(await screen.findByText(/Move of Alpha Striker cancelled/)).toBeInTheDocument();
  });

  it('removes a player', async () => {
    seed();
    render(<ShortlistView />);
    await userEvent.click(
      screen.getByRole('button', { name: 'Remove Beta Keeper from the shortlist' }),
    );
    expect(screen.queryByText('Beta Keeper')).not.toBeInTheDocument();
  });
});

describe('columnKeyboardCoordinates', () => {
  const rect = (left: number) => ({
    left,
    top: 10,
    width: 100,
    height: 300,
    right: left + 100,
    bottom: 310,
  });
  const context = (centre: number) =>
    ({
      collisionRect: {
        left: centre - 20,
        top: 20,
        width: 40,
        height: 40,
        right: centre + 20,
        bottom: 60,
      },
      droppableRects: new Map([
        ['watching', rect(0)],
        ['analysing', rect(120)],
      ]),
      droppableContainers: { getEnabled: () => [{ id: 'analysing' }, { id: 'watching' }] },
    }) as never;
  const press = (code: string, centre: number) =>
    columnKeyboardCoordinates(
      { code, preventDefault: () => undefined } as never,
      { context: context(centre), currentCoordinates: { x: 0, y: 0 }, active: 'x' } as never,
    );

  it('jumps one column right or left and stops at the ends', () => {
    expect(press('ArrowRight', 50)).toEqual({ x: 128, y: 18 });
    expect(press('ArrowLeft', 170)).toEqual({ x: 8, y: 18 });
    expect(press('ArrowRight', 170)).toBeUndefined();
    expect(press('ArrowDown', 50)).toBeUndefined();
  });
});

describe('ExportImport', () => {
  it('lists every problem when the file is invalid and does not import', async () => {
    const onImport = vi.fn();
    render(<ExportImport data={EMPTY_SHORTLIST} onImport={onImport} />);
    const file = new File(
      [JSON.stringify({ version: 1, entries: [{ player_id: 'x' }], dispositions: [] })],
      'bad.json',
      { type: 'application/json' },
    );
    await userEvent.upload(screen.getByTestId('import-input'), file);
    expect(await screen.findByRole('alert')).toHaveTextContent('entries.0.player_id');
    expect(onImport).not.toHaveBeenCalled();
  });

  it('imports a valid export', async () => {
    const onImport = vi.fn();
    render(<ExportImport data={EMPTY_SHORTLIST} onImport={onImport} />);
    const data = addEntry(EMPTY_SHORTLIST, alpha);
    expect(parseShortlistImport(JSON.stringify(data)).ok).toBe(true);
    await userEvent.upload(
      screen.getByTestId('import-input'),
      new File([JSON.stringify(data)], 'ok.json', { type: 'application/json' }),
    );
    expect(await screen.findByText('Imported 1 players.')).toBeInTheDocument();
    expect(onImport).toHaveBeenCalledWith(data);
  });
});

describe('AddToShortlist', () => {
  it('adds the player once, then becomes a link to the board', async () => {
    render(<AddToShortlist player={alpha} />);
    await userEvent.click(screen.getByRole('button', { name: /Add to shortlist/ }));
    expect(screen.getByRole('link', { name: 'On your shortlist' })).toHaveAttribute(
      'href',
      '/shortlist',
    );
    expect(shortlistStore.getSnapshot().data.entries).toHaveLength(1);
  });
});

// Last: it degrades the shared store to memory for the rest of the file.
describe('storage unavailable', () => {
  it('keeps the board working and shows the banner', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    render(<ShortlistView />);
    act(() => shortlistStore.update((d) => addEntry(d, alpha)));
    expect(await screen.findByTestId('storage-banner')).toHaveTextContent(/kept in memory only/);
    expect(screen.getByText('Alpha Striker')).toBeInTheDocument();
  });
});
