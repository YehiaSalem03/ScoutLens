import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NuqsTestingAdapter } from 'nuqs/adapters/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '@/lib/api';
import { SearchBar } from './SearchBar';
import { hasAnyFilter, intentParams } from './DescribeSearch';

const EMPTY: api.SearchIntent['filters'] = {
  pos: null,
  ageMin: null,
  ageMax: null,
  minMinutes: null,
  archetype: null,
  weights: [],
  min: [],
};

function intent(over: Partial<api.SearchIntent> = {}): api.SearchIntent {
  return {
    filters: { ...EMPTY, pos: 'CB', ageMax: 23, archetype: 'ball-playing-centre-back' },
    notes: [],
    unsupported: [],
    source: 'model',
    available: true,
    reason: null,
    refusal: null,
    ...over,
  };
}

function setup(onUrlUpdate?: (qs: string) => void) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <NuqsTestingAdapter
      searchParams="comp=2%2F27&q=old"
      onUrlUpdate={({ queryString }) => onUrlUpdate?.(queryString)}
      hasMemory
    >
      <QueryClientProvider client={client}>
        <SearchBar />
      </QueryClientProvider>
    </NuqsTestingAdapter>,
  );
}

async function openDescribe() {
  await userEvent.click(screen.getByRole('button', { name: 'Describe' }));
}

beforeEach(() => vi.restoreAllMocks());

describe('intentParams', () => {
  it('writes the filters and clears what the description did not mention', () => {
    const p = intentParams({
      ...EMPTY,
      pos: 'ST',
      weights: [{ metric_id: 'pressures', weight: 2 }],
      min: [{ metric_id: 'pressures', min: 70 }],
      archetype: null,
    });
    expect(p).toMatchObject({
      q: null,
      pos: 'ST',
      ageMin: null,
      ageMax: null,
      minMinutes: null,
      weights: 'pressures:2',
      min: 'pressures:70',
      profile: null,
      role: null,
    });
    expect(hasAnyFilter(EMPTY)).toBe(false);
  });
});

describe('Describe mode', () => {
  it('starts in Name mode and switches to a description field with examples', async () => {
    setup();
    expect(screen.getByRole('searchbox')).toBeInTheDocument();
    await openDescribe();
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    expect(
      screen.getByRole('textbox', { name: 'Describe the player you want' }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /centre-back|midfielder|Striker/ })).toHaveLength(
      3,
    );
  });

  it('shows the reading state, then writes filters to the URL and labels the source', async () => {
    let resolve!: (v: api.SearchIntent) => void;
    const spy = vi
      .spyOn(api, 'fetchSearchIntent')
      .mockReturnValue(new Promise((r) => (resolve = r)));
    const updates: string[] = [];
    setup((qs) => updates.push(qs));
    await openDescribe();
    await userEvent.type(
      screen.getByRole('textbox', { name: 'Describe the player you want' }),
      'young ball-playing centre-back{enter}',
    );
    expect(screen.getByText('Reading your description…')).toBeInTheDocument();
    expect(spy).toHaveBeenCalledWith('young ball-playing centre-back', '2/27');
    resolve(intent({ unsupported: ['left-footed'] }));
    expect(await screen.findByText('Read by AI')).toBeInTheDocument();
    expect(screen.getByText('Not in this data: left-footed.')).toBeInTheDocument();
    await waitFor(() => {
      const last = updates.at(-1) ?? '';
      expect(last).toContain('pos=CB');
      expect(last).toContain('ageMax=23');
      expect(last).toContain('profile=ball-playing-centre-back');
      expect(last).not.toContain('q=old');
    });
    // The sentence is never put in the URL.
    expect(updates.join('&')).not.toContain('young');
  });

  it('says "Matched without AI" and why when the rules answered', async () => {
    vi.spyOn(api, 'fetchSearchIntent').mockResolvedValue(
      intent({ source: 'rules', available: false, reason: 'AI is switched off.' }),
    );
    setup();
    await openDescribe();
    await userEvent.click(screen.getAllByRole('button', { name: /Striker/ })[0]!);
    expect(await screen.findByText('Matched without AI')).toBeInTheDocument();
    expect(
      screen.getByText(/AI is switched off\. ScoutLens matched the words it knows/),
    ).toBeInTheDocument();
  });

  it('shows a refusal and leaves the URL alone', async () => {
    vi.spyOn(api, 'fetchSearchIntent').mockResolvedValue(
      intent({ filters: EMPTY, refusal: 'It holds no data on transfer fees.' }),
    );
    const updates: string[] = [];
    setup((qs) => updates.push(qs));
    await openDescribe();
    await userEvent.type(
      screen.getByRole('textbox', { name: 'Describe the player you want' }),
      'cheap striker{enter}',
    );
    expect(await screen.findByText('It holds no data on transfer fees.')).toBeInTheDocument();
    expect(updates).toEqual([]);
  });

  it('says so when no filter could be made, and leaves the URL alone', async () => {
    vi.spyOn(api, 'fetchSearchIntent').mockResolvedValue(
      intent({ filters: EMPTY, source: 'rules', available: false, unsupported: ['fast'] }),
    );
    const updates: string[] = [];
    setup((qs) => updates.push(qs));
    await openDescribe();
    await userEvent.type(
      screen.getByRole('textbox', { name: 'Describe the player you want' }),
      'fast{enter}',
    );
    expect(await screen.findByText(/No filter could be made from that/)).toBeInTheDocument();
    expect(updates).toEqual([]);
  });

  it('shows an error with a retry that sends the sentence again', async () => {
    const spy = vi
      .spyOn(api, 'fetchSearchIntent')
      .mockRejectedValueOnce(new api.ApiError('down', 500))
      .mockResolvedValue(intent());
    setup();
    await openDescribe();
    await userEvent.type(
      screen.getByRole('textbox', { name: 'Describe the player you want' }),
      'poacher{enter}',
    );
    expect(await screen.findByText('Could not read your description')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Read by AI')).toBeInTheDocument();
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('asks the user to wait after a 429', async () => {
    vi.spyOn(api, 'fetchSearchIntent').mockRejectedValue(new api.ApiError('slow down', 429));
    setup();
    await openDescribe();
    await userEvent.type(
      screen.getByRole('textbox', { name: 'Describe the player you want' }),
      'poacher{enter}',
    );
    expect(await screen.findByText(/Too many descriptions/)).toBeInTheDocument();
  });
});
