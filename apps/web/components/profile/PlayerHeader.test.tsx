import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { makeCard } from '@/test/factories';
import type { PlayerHeader as Header } from '@/lib/api';
import { boardTally } from './board-hero';
import { PlayerHeader } from './PlayerHeader';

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
});
