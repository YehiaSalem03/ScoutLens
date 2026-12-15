import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AddToShortlist } from '@/components/profile/AddToShortlist';
import { EMPTY_SHORTLIST, parseShortlistImport } from '@/lib/storage/shortlist-schema';
import { addEntry, addTag, setNotes, shortlistStore } from '@/lib/storage/shortlist-store';
import { columnKeyboardCoordinates } from './Board';
import { ExportImport } from './ExportImport';
import { RatingInput } from './RatingInput';
import { ShortlistView } from './ShortlistView';

vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), info: vi.fn() }),
}));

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
  vi.clearAllMocks();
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
    expect(within(card).queryByRole('combobox')).toBeNull();
    await userEvent.click(within(card).getByRole('button', { name: 'Edit Alpha Striker' }));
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
    await userEvent.click(within(card).getByRole('button', { name: 'Edit Alpha Striker' }));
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

  it('says a removal in a toast, and Undo puts the card back where it was', async () => {
    seed();
    render(<ShortlistView />);
    await userEvent.click(
      screen.getByRole('button', { name: 'Remove Alpha Striker from the shortlist' }),
    );
    expect(screen.queryByText('Alpha Striker')).not.toBeInTheDocument();
    const [message, options] = vi.mocked(toast.success).mock.calls[0] as unknown as [
      string,
      { action: { onClick: () => void } },
    ];
    expect(message).toBe('Removed Alpha Striker from the shortlist');
    act(() => options.action.onClick());
    const names = shortlistStore.getSnapshot().data.entries.map((e) => e.name);
    expect(names).toEqual(['Alpha Striker', 'Beta Keeper']);
  });

  it('undoes a stage change from the toast', async () => {
    seed();
    render(<ShortlistView />);
    const card = screen.getByText('Alpha Striker').closest('li') as HTMLElement;
    await userEvent.click(within(card).getByRole('button', { name: 'Edit Alpha Striker' }));
    await userEvent.selectOptions(within(card).getByRole('combobox'), 'analysing');
    const [message, options] = vi.mocked(toast.success).mock.calls[0] as unknown as [
      string,
      { action: { onClick: () => void } },
    ];
    expect(message).toBe('Moved Alpha Striker to Analysing');
    act(() => options.action.onClick());
    expect(shortlistStore.getSnapshot().data.entries[0]?.column).toBe('watching');
  });

  it('offers three starters on an empty shortlist, and adds them with one click', async () => {
    render(<ShortlistView starters={[alpha, beta]} />);
    expect(within(screen.getByTestId('starters')).getAllByText(/Striker|Keeper/)).toHaveLength(2);
    await userEvent.click(screen.getByRole('button', { name: 'Start with these' }));
    expect(shortlistStore.getSnapshot().data.entries).toHaveLength(2);
    expect(screen.getAllByTestId('shortlist-card')).toHaveLength(2);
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

describe('RatingInput', () => {
  it('is a radio group labelled with the value, with one tab stop', () => {
    const { rerender } = render(<RatingInput value={null} onChange={() => {}} />);
    expect(screen.getByRole('radiogroup', { name: 'Rating, not rated' })).toBeInTheDocument();
    expect(screen.getAllByRole('radio')).toHaveLength(5);
    rerender(<RatingInput value={3} onChange={() => {}} />);
    expect(screen.getByRole('radiogroup', { name: 'Rating, 3 of 5' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: '3 of 5' })).toBeChecked();
    expect(screen.getByRole('radio', { name: '3 of 5' })).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('radio', { name: '2 of 5' })).toHaveAttribute('tabindex', '-1');
  });

  it('moves and selects with the arrow keys, Home and End, and clears with Delete', async () => {
    const onChange = vi.fn();
    render(<RatingInput value={3} onChange={onChange} />);
    screen.getByRole('radio', { name: '3 of 5' }).focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(onChange).toHaveBeenLastCalledWith(4);
    await userEvent.keyboard('{End}');
    expect(onChange).toHaveBeenLastCalledWith(5);
    await userEvent.keyboard('{Home}');
    expect(onChange).toHaveBeenLastCalledWith(1);
    await userEvent.keyboard('{Delete}');
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it('clears when the chosen pip is clicked again', async () => {
    const onChange = vi.fn();
    render(<RatingInput value={2} onChange={onChange} />);
    await userEvent.click(screen.getByRole('radio', { name: '2 of 5' }));
    expect(onChange).toHaveBeenCalledWith(null);
    await userEvent.click(screen.getByRole('radio', { name: '4 of 5' }));
    expect(onChange).toHaveBeenLastCalledWith(4);
  });
});

describe('shortlist card', () => {
  it('shows the rating, the first two lines of the note and the tags, and rates from the card', async () => {
    act(() => {
      shortlistStore.update((d) => addEntry(d, alpha));
      shortlistStore.update((d) => setNotes(d, '1:9001_1', 'Line one\nLine two\nLine three'));
      shortlistStore.update((d) => addTag(addTag(d, '1:9001_1', 'loan'), '1:9001_1', 'left foot'));
    });
    render(<ShortlistView />);
    const card = screen.getByTestId('shortlist-card');
    expect(within(card).getByRole('radiogroup', { name: 'Rating, not rated' })).toBeInTheDocument();
    expect(within(card).getByTestId('card-note')).toHaveClass('line-clamp-2');
    expect(within(card).getByTestId('card-note')).toHaveTextContent('Line one');
    expect(within(card).getByRole('list', { name: 'Tags' })).toHaveTextContent('loanleft foot');
    await userEvent.click(within(card).getByRole('radio', { name: '4 of 5' }));
    expect(within(card).getByRole('radiogroup', { name: 'Rating, 4 of 5' })).toBeInTheDocument();
    expect(
      JSON.parse(window.localStorage.getItem('scoutlens.shortlist.v1') ?? '{}').entries[0].rating,
    ).toBe(4);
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
