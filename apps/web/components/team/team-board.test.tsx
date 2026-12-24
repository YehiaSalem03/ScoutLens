import { render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import type { Card } from '@scoutlens/shared';
import { describe, expect, it, vi } from 'vitest';
import type { LeagueTable as League, SquadLineup } from '@/lib/api';
import { DivergingBar } from './DivergingBar';
import { HeroKpis } from './HeroKpis';
import { LeagueTable } from './LeagueTable';
import { XiBoard } from './XiBoard';
import { WindowSwitch } from './WindowSwitch';
import { TeamTabs } from './TeamTabs';
import { formatStat } from './read';

// MagnetDrop only animates; the mock exposes the delay each magnet was given.
vi.mock('@/components/motion/MagnetDrop', () => ({
  MagnetDrop: ({ children, delay }: { children: ReactNode; delay?: number }) => (
    <span data-testid="drop" data-delay={delay}>
      {children}
    </span>
  ),
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const lineup = {
  team_id: 4,
  name: 'Synthetic FC',
  comp_season: '2_27',
  matches: 38,
  formation: '4-3-3',
  caveats: [],
  slots: [
    {
      slot_id: 'GK1',
      position: 'Goalkeeper',
      position_group: 'GK',
      label: 'Goalkeeper',
      x: 50,
      y: 92,
      player: {
        player_id: 11,
        name: 'Kasper Schmeichel',
        nickname: null,
        minutes: 3420,
        minutes_share: 1,
      },
    },
    {
      slot_id: 'ST1',
      position: 'Center Forward',
      position_group: 'ST',
      label: 'Striker',
      x: 50,
      y: 12,
      player: {
        player_id: 12,
        name: 'Jamie Richard Vardy',
        nickname: 'Jamie Vardy',
        minutes: 3000,
        minutes_share: 0.9,
      },
    },
    {
      slot_id: 'CB1',
      position: 'Center Back',
      position_group: 'CB',
      label: 'Centre-back',
      x: 37,
      y: 76,
      player: null,
    },
  ],
} as unknown as SquadLineup;

describe('XiBoard', () => {
  it('draws one linked magnet per filled slot, at the slot position, and skips empty slots', () => {
    render(<XiBoard lineup={lineup} comp="2_27" />);
    const board = screen.getByRole('group', {
      name: 'Synthetic FC: the players with the most minutes in each position',
    });
    const links = within(board).getAllByRole('link');
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAttribute('href', '/players/11?comp=2_27');
    expect(links[0]).toHaveAccessibleName("Open Kasper Schmeichel's profile");
    expect(links[1]).toHaveAccessibleName("Open Jamie Vardy's profile");
    const slot = links[0]!.closest('div')!;
    expect(slot.style.left).toBe('50%');
    expect(slot.style.top).toBe('92%');
    expect(screen.getByText('Schmeichel')).toBeInTheDocument();
    // The name carries a halo in the pitch colour so it reads over the pitch lines.
    expect(screen.getByText('Schmeichel').className).toContain('[paint-order:stroke_fill]');
    expect(screen.getByText(/most-used formation \(4-3-3\).* over 38 matches/)).toBeInTheDocument();
  });

  it('drops the goalkeeper first, then the rest from the back of the pitch to the front', () => {
    render(<XiBoard lineup={lineup} comp="2_27" />);
    const drops = screen.getAllByTestId('drop');
    const order = drops.map((d) => [
      within(d).getByRole('link').getAttribute('href'),
      Number(d.getAttribute('data-delay')),
    ]);
    expect(order).toEqual([
      ['/players/11?comp=2_27', 0],
      ['/players/12?comp=2_27', 0.06],
    ]);
  });

  it('names the formation in the caption when the slots carry a position', () => {
    const withPositions = {
      ...lineup,
      slots: lineup.slots.map((s, i) => ({
        ...s,
        position: i === 0 ? 'Goalkeeper' : 'Center Forward',
      })),
    } as SquadLineup;
    render(<XiBoard lineup={withPositions} comp="2_27" />);
    expect(screen.getByText(/The most-used formation \(4-3-3\)/)).toBeInTheDocument();
  });

  it('says the shape is standard when the source recorded no positions', () => {
    const legacy = {
      ...lineup,
      slots: lineup.slots.map((s) => ({ ...s, position: null })),
    } as SquadLineup;
    render(<XiBoard lineup={legacy} comp="2_27" />);
    expect(screen.queryByText(/The most-used formation/)).not.toBeInTheDocument();
    expect(screen.getByText(/did not record this team's formation/)).toBeInTheDocument();
  });

  it('renders nothing when no slot has a player', () => {
    const empty = { ...lineup, slots: lineup.slots.map((s) => ({ ...s, player: null })) };
    const { container } = render(<XiBoard lineup={empty as SquadLineup} comp="2_27" />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('LeagueTable diverging bar', () => {
  const table = {
    comp_season: '2_27',
    rows: [
      {
        rank: 1,
        team_id: 4,
        name: 'Leicester',
        matches: 38,
        pts: 81,
        xpts: 65.8,
        points_left: -15.2,
        gd: 32,
        xgd: 10.1,
      },
      {
        rank: 2,
        team_id: 5,
        name: 'Villa',
        matches: 38,
        pts: 17,
        xpts: 29.4,
        points_left: 12.4,
        gd: -40,
        xgd: -12,
      },
    ],
  } as unknown as League;

  it('prints the signed figure and grows the bar from the midpoint on a shared scale', () => {
    const { container } = render(<LeagueTable table={table} />);
    const rows = screen.getAllByTestId('team-row');
    expect(rows[0]).toHaveTextContent('▲ +15.2');
    expect(rows[1]).toHaveTextContent('▼ -12.4');
    const fills = container.querySelectorAll<HTMLElement>('[aria-hidden="true"] > span[style]');
    expect(fills).toHaveLength(2);
    expect(fills[0]!.className).toContain('bg-chart-2');
    expect(fills[0]!.style.width).toBe('50%');
    expect(fills[1]!.className).toContain('bg-chart-1');
    expect(parseFloat(fills[1]!.style.width)).toBeCloseTo((12.4 / 15.2) * 50, 3);
    expect(within(rows[0]!).getByText('15.2 points above expected')).toHaveClass('sr-only');
  });

  it('draws no fill for a team on its expectation', () => {
    const { container } = render(<DivergingBar value={0} max={10} />);
    expect(container.querySelector('[style]')).toBeNull();
  });
});

describe('team hero figures', () => {
  it('prints season points as a whole number and xG to one decimal (D8)', () => {
    expect(formatStat(81, 'points', 'pts')).toBe('81');
    expect(formatStat(57.94, 'points', 'xpts')).toBe('57.9');
    expect(formatStat(61.236, 'xG', 'xg_for')).toBe('61.2');
    expect(formatStat(8.123, 'passes per action', 'ppda')).toBe('8.12');
    expect(formatStat(0.104, 'xG', 'npxg_per_shot')).toBe('0.10');
    const card = {
      kpis: [
        { id: 'pts', label: 'Points', value: 81, unit: 'points', rank: 1, of: 20, end: 'top' },
      ],
    } as unknown as Card;
    render(<HeroKpis card={card} />);
    expect(screen.getByTestId('hero-kpis')).toHaveTextContent('81');
    expect(screen.getByTestId('hero-kpis')).not.toHaveTextContent('81.0');
  });
});

describe('team navigation', () => {
  it('marks the active tab for an underline and keeps the window off the tab bar', () => {
    render(<TeamTabs teamId={4} comp="2_27" tab="insights" />);
    expect(screen.getByRole('link', { name: 'Insights' })).toHaveAttribute('aria-current', 'page');
    expect(screen.queryByText('Last 5')).not.toBeInTheDocument();
  });

  it('puts the window switch on the table it controls and returns to that card', () => {
    render(<WindowSwitch teamId={4} comp="2_27" window="last_10" />);
    expect(screen.getByRole('link', { name: 'Last 10' })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('link', { name: 'Season' })).toHaveAttribute(
      'href',
      '/teams/4?comp=2_27&window=season#card-xpts_by_match',
    );
  });
});
