import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NuqsTestingAdapter, type OnUrlUpdateFunction } from 'nuqs/adapters/testing';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MatchMoments } from '@/lib/api';
import { KeyMoments } from './KeyMoments';
import { action, LOSER, MATCH, moment, RUNNER, step, STRIKER } from './test-moments';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const OWN_GOAL: MatchMoments = {
  match_id: 9,
  moments: [
    moment({
      own_goal: true,
      player: LOSER,
      steps: [
        step(1, RUNNER, [action(1)]),
        step(2, LOSER, [action(30, { kind: 'own_goal', end_x: null, end_y: null })]),
      ],
    }),
  ],
};

function show(data: MatchMoments | null = MATCH, search = '', onUrlUpdate?: OnUrlUpdateFunction) {
  render(
    <NuqsTestingAdapter searchParams={search} hasMemory {...(onUrlUpdate ? { onUrlUpdate } : {})}>
      <KeyMoments data={data} teamNames={{ home: 'Alpha', away: 'Beta' }} comp="2/27" />
    </NuqsTestingAdapter>,
  );
}

const list = () => within(screen.getByRole('list', { name: 'Moments' }));
const selected = () => list().getByRole('button', { pressed: true });
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const position = () => screen.getByTestId('moment-position').textContent;

afterEach(() => vi.useRealTimers());

describe('KeyMoments', () => {
  it('opens the first goal, drawn whole, and hides filters with nothing in them', () => {
    show();
    expect(selected()).toHaveTextContent('23:06');
    expect(position()).toBe('Whole move, 3 steps');
    const filters = within(screen.getByRole('group', { name: 'Filter moments' }));
    expect(filters.getByRole('button', { name: 'All 2' })).toBeInTheDocument();
    expect(filters.queryByRole('button', { name: /Won high/ })).toBeNull();
    expect(screen.queryAllByTestId('moment-positions')).toHaveLength(0);
    expect(screen.getAllByRole('link', { name: 'Bo Runner' })[0]).toHaveAttribute(
      'href',
      '/players/2?comp=2%2F27',
    );
  });

  it('opens the linked moment and writes the next choice to the URL', async () => {
    const onUrl = vi.fn();
    show(MATCH, '?moment=67', onUrl);
    expect(selected()).toHaveTextContent('45:02');
    await userEvent.click(list().getByRole('button', { name: /23:06/ }));
    expect(onUrl).toHaveBeenLastCalledWith(expect.objectContaining({ queryString: '?moment=30' }));
    expect(selected()).toHaveTextContent('23:06');
  });

  it('selects the first shown moment when a filter hides the chosen one', async () => {
    show();
    await userEvent.click(screen.getByRole('button', { name: 'Set pieces 1' }));
    expect(list().getAllByRole('button')).toHaveLength(1);
    expect(selected()).toHaveTextContent('45:02');
  });

  it('steps by Previous and Next, announces them and shows positions only at the shot', () => {
    show();
    press('Next');
    expect(position()).toBe('Step 1 of 3');
    expect(screen.getByTestId('moment-announcement')).toHaveTextContent('Step 1 of 3: Ada Gloves');
    expect(screen.getByRole('button', { name: 'Previous' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(screen.queryAllByTestId('moment-positions')).toHaveLength(0);
    press('Show step 3');
    // One drawing for phones, one for wider screens.
    expect(screen.getAllByTestId('moment-positions')).toHaveLength(2);
    expect(screen.getByText("Players' positions are known only at the shot.")).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Players at the shot' })).toHaveTextContent(
      'Ed Keeper, opponent, goalkeeper',
    );
  });

  it('says on earlier steps that the last one shows the positions', () => {
    show();
    const later = () => screen.queryByText(/The last step also shows/);
    expect(later()).toBeInTheDocument();
    press('Next');
    expect(later()).toBeInTheDocument();
    press('Show step 3');
    expect(later()).toBeNull();
    fireEvent.click(list().getByRole('button', { name: /45:02/ }));
    expect(later()).toBeNull();
  });

  it('says when a shot has no positions', () => {
    show(MATCH, '?moment=67');
    press('Previous');
    expect(position()).toBe('Step 2 of 2');
    expect(
      screen.getByText('Player positions were not recorded for this moment.'),
    ).toBeInTheDocument();
  });

  it('plays to the shot without announcing, and another moment stops it', () => {
    vi.useFakeTimers();
    show();
    expect(position()).toBe('Whole move, 3 steps');
    press('Play the move');
    expect(position()).toBe('Step 1 of 3');
    act(() => vi.advanceTimersByTime(900));
    expect(position()).toBe('Step 2 of 3');
    expect(screen.getByTestId('moment-announcement')).toBeEmptyDOMElement();
    act(() => vi.advanceTimersByTime(900));
    expect(position()).toBe('Step 3 of 3');
    expect(screen.getByRole('button', { name: 'Play the move' })).toBeInTheDocument();

    press('Play the move');
    fireEvent.click(list().getByRole('button', { name: /45:02/ }));
    act(() => vi.advanceTimersByTime(2_000));
    expect(position()).toBe('Whole move, 2 steps');
  });

  it('stops playing when the tab is hidden', () => {
    vi.useFakeTimers();
    show();
    press('Play the move');
    const hidden = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    fireEvent(document, new Event('visibilitychange'));
    act(() => vi.advanceTimersByTime(2_000));
    expect(position()).toBe('Step 1 of 3');
    hidden.mockRestore();
  });

  it('folds the early steps of a long move until asked', () => {
    const steps = Array.from({ length: 11 }, (_, i) =>
      step(i + 1, i % 2 ? RUNNER : STRIKER, [action(i === 10 ? 30 : i)]),
    );
    show({ match_id: 9, moments: [moment({ steps })] });
    const items = () =>
      within(screen.getByRole('list', { name: 'Steps of the move' })).getAllByRole('listitem');
    expect(items()).toHaveLength(8);
    press('Show 3 earlier steps');
    expect(items()).toHaveLength(11);
    press('Hide earlier steps');
    expect(items()).toHaveLength(8);
  });

  it('says which team an own goal counts for', () => {
    show(OWN_GOAL);
    expect(selected()).toHaveTextContent('For Alpha');
  });

  it("colours an own goal's scorer as the other team", () => {
    show(OWN_GOAL);
    expect(screen.getByRole('button', { name: 'Show step 1' })).toHaveClass('bg-magnet-red');
    expect(screen.getByRole('button', { name: 'Show step 2' })).toHaveClass('bg-magnet-blue');
    const disc = screen.getAllByTestId('moment-disc')[1]!;
    expect(disc.querySelector('circle[fill="var(--magnet-blue)"]')).not.toBeNull();
  });

  it('keeps the own goal ring round a disc that was moved', () => {
    // Both steps start on the same spot, so the second disc is nudged off it.
    show(OWN_GOAL);
    const [first, second] = screen.getAllByTestId('moment-disc');
    const ring = within(second!).getByTestId('moment-own-goal');
    const disc = second!.querySelector('circle[fill="var(--magnet-blue)"]')!;
    const other = first!.querySelector('circle[fill="var(--magnet-red)"]')!;
    const at = (el: Element) => [el.getAttribute('cx'), el.getAttribute('cy')];
    expect(at(ring)).toEqual(at(disc));
    expect(at(disc)).not.toEqual(at(other));
  });

  it('shows a move one step over the limit whole', () => {
    const steps = Array.from({ length: 9 }, (_, i) => step(i + 1));
    show({ match_id: 9, moments: [moment({ steps })] });
    const items = within(screen.getByRole('list', { name: 'Steps of the move' }));
    expect(items.getAllByRole('listitem')).toHaveLength(9);
    expect(screen.queryByRole('button', { name: /earlier step/ })).toBeNull();
  });

  it('says so when there is nothing to list, or the load failed', () => {
    show({ match_id: 9, moments: [] });
    expect(screen.getByText(/No goals or big chances/)).toBeInTheDocument();
    show(null);
    expect(screen.getByText(/could not be loaded/)).toBeInTheDocument();
  });
});
