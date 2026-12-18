import { render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCard } from '@/test/factories';
import type { PlayerHeader as Header } from '@/lib/api';
import { boardTally } from './board-hero';
import { PlayerHeader } from './PlayerHeader';

/** jsdom cannot upgrade NumberFlow's custom element, so it is a plain element (see motion.test.tsx). */
vi.mock('@number-flow/react', () => ({
  default: (props: { value: number; 'aria-label'?: string }) => {
    const Host = 'number-flow-react' as unknown as React.ElementType;
    return <Host data-value={props.value} aria-label={props['aria-label']} />;
  },
}));

/**
 * jsdom has no IntersectionObserver. Nothing scrolls into view unless a test sets `onScreen`; then
 * every observed element reports as visible once its caller has finished setting up.
 */
let onScreen = false;
class IdleObserver {
  constructor(private cb: IntersectionObserverCallback) {}
  observe(el: Element) {
    if (!onScreen) return;
    queueMicrotask(() =>
      this.cb(
        [{ isIntersecting: true, intersectionRatio: 1, target: el } as IntersectionObserverEntry],
        this as unknown as IntersectionObserver,
      ),
    );
  }
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}
beforeEach(() => {
  onScreen = false;
  vi.stubGlobal('IntersectionObserver', IdleObserver);
});
afterEach(() => vi.unstubAllGlobals());

const shot = (id: string, o: Record<string, unknown> = {}) => ({
  event_id: id,
  minute: 10,
  x: 108,
  y: 40,
  xg: 0.5,
  outcome: 'Saved',
  is_goal: false,
  is_penalty: false,
  body_part: 'Right Foot',
  ...o,
});

function shotsCard(rows: Record<string, unknown>[]) {
  return makeCard({ id: 'shot_map', type: 'shot_map', rows });
}

const header = {
  player_id: 5,
  name: 'Riyad Mahrez',
  nickname: null,
  comp_season: '2/27',
  team_name: 'Leicester City',
  position_group: 'AM',
  age_at_start: 24.5,
  minutes: 3000,
  matches: 36,
  seasons: [{ comp_season: '2/27', team_name: 'Leicester City' }],
} as unknown as Header;

describe('boardTally', () => {
  it('counts non-penalty goals against the summed non-penalty xG', () => {
    const tally = boardTally(
      shotsCard([
        shot('a', { is_goal: true, outcome: 'Goal', xg: 0.3 }),
        shot('b', { xg: 0.2 }),
        shot('c', { is_goal: true, outcome: 'Goal', is_penalty: true, xg: 0.76 }),
      ]),
    );
    expect(tally?.shots).toHaveLength(2);
    expect(tally?.goals).toBe(1);
    expect(tally?.npxg).toBeCloseTo(0.5);
  });
  it('is null for a failed, empty or penalty-only card', () => {
    expect(boardTally(null)).toBeNull();
    expect(boardTally(makeCard({ has_data: false }))).toBeNull();
    expect(boardTally(shotsCard([shot('p', { is_penalty: true })]))).toBeNull();
  });
});

describe('PlayerHeader board hero', () => {
  const rows = [
    ...Array.from({ length: 4 }, (_, i) =>
      shot(`g${i}`, { is_goal: true, outcome: 'Goal', xg: 0.25 }),
    ),
    shot('m1', { xg: 0.25 }),
  ];

  it('shows the tally, one finding and the shot map with his magnet', () => {
    render(
      <PlayerHeader header={header} tally={boardTally(shotsCard(rows))} takeaway="Fallback." />,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Riyad Mahrez' })).toBeInTheDocument();
    const tally = screen.getByRole('group', { name: 'Non-penalty goals against expected goals' });
    expect(within(tally).getByText('4')).toBeInTheDocument();
    expect(within(tally).getByText('1.3')).toBeInTheDocument();
    expect(
      screen.getByText('4 non-penalty goals from 1.3 expected: 2.8 more than the chances suggest.'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('img', { name: /Shot map of 5 non-penalty shots in the attacking third/ }),
    ).toBeInTheDocument();
    // The magnet carries the player's name for assistive tech, and the old KPI tiles are gone.
    expect(screen.getByTestId('board-magnet')).toHaveTextContent(
      'Riyad Mahrez, average shot position',
    );
    expect(screen.queryByRole('group', { name: 'Headline figures' })).not.toBeInTheDocument();
  });

  it('falls back to the highlights sentence and no pitch when there are no shots', () => {
    render(<PlayerHeader header={header} tally={null} takeaway="Strong on chance creation." />);
    expect(screen.getByText('Strong on chance creation.')).toBeInTheDocument();
    expect(screen.queryByTestId('board-magnet')).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: /Non-penalty goals/ })).not.toBeInTheDocument();
  });

  it('shows the role beside the position, and nothing when the player has none', () => {
    const { rerender } = render(
      <PlayerHeader
        header={{ ...header, role_label: 'Creative midfielder' }}
        tally={null}
        takeaway={null}
      />,
    );
    expect(screen.getByText('Creative midfielder')).toBeInTheDocument();
    rerender(
      <PlayerHeader header={{ ...header, role_label: null }} tally={null} takeaway={null} />,
    );
    expect(screen.queryByText('Creative midfielder')).not.toBeInTheDocument();
    expect(screen.queryByText('No role')).not.toBeInTheDocument();
  });

  it('keeps the name, the role line and the tally figures as plain final text', () => {
    render(
      <PlayerHeader header={header} tally={boardTally(shotsCard(rows))} takeaway="Fallback." />,
    );
    // The figures are tickers; before they roll (and without motion) they read as the exact text.
    const tally = screen.getByRole('group', { name: 'Non-penalty goals against expected goals' });
    expect(within(tally).getByText('4')).toBeVisible();
    expect(within(tally).getByText('1.3')).toBeVisible();
    expect(screen.getByText('Leicester City')).toBeInTheDocument();
  });

  it('lands every shot at its exact place, at once, when the map is not being watched', () => {
    render(
      <PlayerHeader header={header} tally={boardTally(shotsCard(rows))} takeaway="Fallback." />,
    );
    const marks = screen.getAllByRole('graphics-symbol');
    expect(marks).toHaveLength(5);
    for (const mark of marks) expect(mark).toHaveAttribute('opacity', '1');
    expect(screen.queryByTestId('goal-ring')).not.toBeInTheDocument();
  });

  it('rains the shots in by minute once on screen, rings the goals, and ends on the data', async () => {
    onScreen = true;
    const minutes = [5, 20, 40, 60, 80];
    const timed = minutes.map((minute, i) =>
      shot(`t${i}`, {
        minute,
        is_goal: i % 2 === 0,
        outcome: i % 2 === 0 ? 'Goal' : 'Saved',
        xg: 0.25,
      }),
    );
    render(
      <PlayerHeader header={header} tally={boardTally(shotsCard(timed))} takeaway="Fallback." />,
    );
    const marks = () => screen.getAllByRole('graphics-symbol');
    const radii = marks().map((m) => m.getAttribute('r'));
    let sawRing = false;
    let sawHidden = false;
    await waitFor(
      () => {
        sawRing ||= screen.queryAllByTestId('goal-ring').length > 0;
        sawHidden ||= marks().some((m) => Number(m.getAttribute('opacity')) < 1);
        // Finished: nothing half-landed, no ring left behind.
        expect(marks().every((m) => m.getAttribute('opacity') === '1')).toBe(true);
        expect(sawHidden).toBe(true);
        expect(screen.queryAllByTestId('goal-ring')).toHaveLength(0);
      },
      { timeout: 3000 },
    );
    expect(sawRing).toBe(true);
    expect(marks().map((m) => m.getAttribute('r'))).toEqual(radii);
  });
});
