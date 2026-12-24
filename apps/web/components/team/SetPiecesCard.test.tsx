import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Card } from '@scoutlens/shared';
import { BoardShotMap } from '@/components/pitch/BoardShotMap';
import { readShots } from '@/components/pitch/parse';
import * as api from '@/lib/api';
import { SetPiecesCard } from './SetPiecesCard';
import { setPiecesCard, shot, SHOTS } from './set-pieces.fixtures';

class IdleObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}
beforeEach(() => vi.stubGlobal('IntersectionObserver', IdleObserver));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

function renderCard(card: Card = setPiecesCard()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <SetPiecesCard card={card} teamId={1} comp="2_27" dataVersion="dv1" />
    </QueryClientProvider>,
  );
}

const answer = (data: api.TeamSetPieces = SHOTS) =>
  vi.spyOn(api, 'fetchTeamSetPieces').mockResolvedValue(data);
const mapOf = (side: 'for' | 'against') => screen.findByTestId(`set-piece-map-${side}`);
const viewBoxOf = (map: HTMLElement) => within(map).getByRole('img').getAttribute('viewBox');

describe('Set pieces card', () => {
  it('states goals against xG, the usual range and each rank with its likely range', () => {
    answer();
    renderCard();
    const dangerous = screen.getByTestId('set-piece-summary-for');
    expect(
      within(dangerous).getByRole('heading', { name: 'How dangerous are they?' }),
    ).toBeInTheDocument();
    expect(dangerous).toHaveTextContent('1 goal from 1.2 xG');
    expect(dangerous).toHaveTextContent('Usual range for these chances: 0 to 3 goals');
    expect(within(dangerous).getByTestId('rank-for-xg')).toHaveTextContent(
      '2nd most (likely 1st to 4th)',
    );
    expect(within(dangerous).getByTestId('rank-for-shots')).toHaveTextContent(
      'the most (likely 1st)',
    );
    expect(dangerous).toHaveTextContent(
      'Corners alone: xG the most (likely 1st to 3rd); shots 4th most (likely 2nd to 6th).',
    );
    const defend = screen.getByTestId('set-piece-summary-against');
    expect(defend).toHaveTextContent('1 goal conceded from 1.2 xG');
    expect(within(defend).getByTestId('rank-against-xg')).toHaveTextContent(
      '5th fewest (likely 3rd to 6th)',
    );
    expect(screen.getAllByTestId('rank-ruler')).toHaveLength(4);
  });

  it('closes the totals: set pieces, penalties, open play and own goals', () => {
    answer();
    renderCard();
    // Goals 1 set piece + 1 penalty + 3 open play + 1 own; xG 1.2 + 0.8 + 2.5 = 4.5.
    expect(screen.getByTestId('set-piece-types-for')).toHaveTextContent(
      'The rest: 1 goal from 1 penalty, 3 goals from open play and 1 own goal. In all, 6 goals scored from 4.5 xG.',
    );
    const table = within(screen.getByTestId('set-piece-types-for')).getByRole('table');
    const rows = within(table).getAllByRole('row');
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining('Taken'),
      'Corners10410.8',
      'Free kicks5200.3',
      'Direct free kicks1100.1',
      'Long throws2000.0',
      'All set pieces18711.2',
    ]);
  });

  it('drives both pitches from one filter and keeps the pitch when there is nothing to show', async () => {
    answer();
    renderCard();
    const taken = await mapOf('for');
    const faced = await mapOf('against');
    // All: a, b, c, d for (0.5 + 0.3 + 0.3 + 0.1) and e against.
    expect(taken).toHaveTextContent('4 shots, 1 goal, 1.2 xG');
    expect(faced).toHaveTextContent('1 shot, 0 goals, 0.2 xG');
    const all = screen.getByRole('button', { name: 'All' });
    expect(all).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByText(/These lists cover all set pieces/)).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Corners' }));
    expect(screen.getByRole('button', { name: 'Corners' })).toHaveAttribute('aria-pressed', 'true');
    expect(all).toHaveAttribute('aria-pressed', 'false');
    expect(await mapOf('for')).toHaveTextContent('2 shots, 1 goal, 0.8 xG');
    expect(within(await mapOf('for')).getAllByRole('graphics-symbol')).toHaveLength(2);
    expect(screen.getByText(/These lists cover all set pieces/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Long throws' }));
    const empty = await mapOf('for');
    expect(within(empty).getAllByText('No shots from long throws').length).toBeGreaterThan(0);
    expect(within(empty).getByRole('img')).toBeInTheDocument();
    expect(within(empty).queryAllByRole('graphics-symbol')).toHaveLength(0);
  });

  it('names the shooter on each mark and in the hidden table, and summarises each pitch', async () => {
    answer();
    renderCard();
    const taken = await mapOf('for');
    expect(
      within(taken).getByRole('graphics-symbol', { name: /^Test Taker: 10' Off T/ }),
    ).toBeInTheDocument();
    expect(
      within(taken).getByRole('img', { name: 'Shots taken, all: 4 shots, 1 goal, 1.2 xG' }),
    ).toBeInTheDocument();
    expect(within(taken).getByRole('columnheader', { name: 'Player' })).toBeInTheDocument();
  });

  it('shows the attacking half, or the whole pitch when a shot comes from further out', async () => {
    answer();
    const { unmount } = renderCard();
    expect(viewBoxOf(await mapOf('for'))).toBe('0 0 80 60');
    unmount();
    answer({
      ...SHOTS,
      shots: {
        ...SHOTS.shots,
        against: [shot('far', { x: 55, origin: 'direct_free_kick' })],
      },
    });
    renderCard();
    // Both pitches share the view, so they can be compared.
    expect(viewBoxOf(await mapOf('for'))).toBe('0 0 80 120');
    expect(viewBoxOf(await mapOf('against'))).toBe('0 0 80 120');
  });

  it('keeps the half pitch for a shot just inside it', async () => {
    answer({
      ...SHOTS,
      shots: { ...SHOTS.shots, against: [shot('near', { x: 60.8, origin: 'direct_free_kick' })] },
    });
    renderCard();
    expect(viewBoxOf(await mapOf('against'))).toBe('0 0 80 60');
  });

  it('draws a goal over the misses, even when it was the bigger chance', async () => {
    answer({
      ...SHOTS,
      shots: {
        ...SHOTS.shots,
        for: [shot('goal', { xg: 0.8, is_goal: true, outcome: 'Goal' }), shot('miss', { xg: 0.1 })],
      },
    });
    renderCard();
    const marks = within(await mapOf('for')).getAllByRole('graphics-symbol');
    expect(marks.at(-1)).toHaveAccessibleName(/Goal/);
  });

  it('links the targets and takers to their profiles', async () => {
    answer();
    renderCard();
    const targets = await screen.findByTestId('set-piece-targets');
    expect(within(targets).getByRole('link', { name: 'Test Header' })).toHaveAttribute(
      'href',
      '/players/7?comp=2_27',
    );
    expect(targets).toHaveTextContent('3 shots, 1 goal, 1.1 xG');
    const takers = screen.getByTestId('set-piece-takers');
    expect(takers).toHaveTextContent('9 corners, 1 free kick, 1 direct (0 goals)');
    expect(takers).toHaveTextContent('Deliveries led to 5 shots, 1 goal, 1.0 xG');
  });

  it('keeps the summary and tables when the shots fail to load, and retries', async () => {
    const spy = vi
      .spyOn(api, 'fetchTeamSetPieces')
      .mockRejectedValueOnce(new api.ApiError('down', 500))
      .mockResolvedValue(SHOTS);
    renderCard();
    expect(
      screen.getByRole('status', { name: 'Loading set-piece shots and players' }),
    ).toBeInTheDocument();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('The set-piece shots and players did not load');
    expect(screen.getByTestId('set-piece-summary-for')).toHaveTextContent('1 goal from 1.2 xG');
    expect(screen.getByTestId('set-piece-types-for')).toBeInTheDocument();
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.getByTestId('set-piece-map-for')).toBeInTheDocument());
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('says why there is no ruler: one team, or no xG', () => {
    answer();
    const { unmount } = renderCard(setPiecesCard({ for: { of: 1 } }));
    const alone = screen.getByTestId('set-piece-summary-for');
    expect(alone).toHaveTextContent('No league rank: it needs at least two teams.');
    expect(within(alone).queryByTestId('rank-ruler')).not.toBeInTheDocument();
    unmount();
    renderCard(
      setPiecesCard({
        for: { xg: null, goals_lo: null, goals_hi: null, rank_xg: null },
      }),
    );
    const noXg = screen.getByTestId('set-piece-summary-for');
    expect(noXg).toHaveTextContent('1 goal from 7 shots');
    expect(noXg).not.toHaveTextContent('Usual range');
    expect(within(noXg).getByTestId('rank-for-xg')).toHaveTextContent(
      'No xG rank: the xG model was not applied to these matches.',
    );
    expect(within(noXg).getAllByTestId('rank-ruler')).toHaveLength(1);
  });
});

describe('BoardShotMap without the new props', () => {
  it('keeps the profile wording, the attacking third and a table without names', () => {
    render(<BoardShotMap shots={readShots([shot('p', {})])} />);
    const img = screen.getByRole('img', {
      name: 'Shot map of 1 non-penalty shot in the attacking third',
    });
    expect(img).toHaveAttribute('viewBox', '0 0 80 40');
    expect(screen.getByText('Circle size is xG.')).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Player' })).not.toBeInTheDocument();
    expect(screen.getByRole('graphics-symbol')).toHaveAccessibleName(/^10' Off T/);
  });
});
