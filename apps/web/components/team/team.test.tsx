import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import type { Card, Dashboard } from '@scoutlens/shared';
import { afterEach, beforeEach, describe, expect, it, vi, onTestFinished } from 'vitest';
import * as api from '@/lib/api';
import { searchHref, teamHref, parseTab, parseWindow } from '@/lib/team-params';
import { ActionsPanel, parseActions } from './ActionsPanel';
import { HeadlineFigure } from './HeadlineFigure';
import { HeroKpis } from './HeroKpis';
import { LeagueTable, PtsVsExpected } from './LeagueTable';
import { DivergingBar } from './DivergingBar';
import { TeamTabs } from './TeamTabs';
import { SeasonGlance } from './SeasonGlance';
import { TeamCards } from './TeamCards';
import { TeamHero } from './TeamHero';
import { WhatIfPanel } from './WhatIfPanel';
import { dropoffNumbers, XptsTable } from './XptsTable';
import { WeakPositions } from './WeakPositions';
import { ResultChip } from './ResultChip';
import { parseWaterfall, Waterfall, wrapLabel } from './Waterfall';

/**
 * jsdom has no IntersectionObserver. Nothing scrolls into view unless a test sets `onScreen`;
 * Motion keeps one observer per option set for the whole file, so the switch lives here.
 */
let onScreen = false;
class IdleObserver {
  constructor(private cb: IntersectionObserverCallback) {}
  observe(el: Element) {
    if (!onScreen) return;
    const entry = { isIntersecting: true, intersectionRatio: 1, target: el };
    queueMicrotask(() =>
      this.cb([entry as IntersectionObserverEntry], this as unknown as IntersectionObserver),
    );
  }
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}
beforeEach(() => vi.stubGlobal('IntersectionObserver', IdleObserver));
afterEach(() => {
  onScreen = false;
  vi.unstubAllGlobals();
});

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

/** jsdom cannot upgrade NumberFlow's custom element, so it paints the number it is given. */
vi.mock('@number-flow/react', () => ({
  default: (props: {
    value: number;
    prefix?: string;
    suffix?: string;
    format?: Intl.NumberFormatOptions;
  }) => (
    <span>
      {props.prefix}
      {new Intl.NumberFormat('en-US', props.format).format(props.value)}
      {props.suffix}
    </span>
  ),
}));

/** Synthetic card with the Card envelope's defaults; each test overrides what it exercises. */
function card(over: Partial<Card> & Pick<Card, 'id' | 'type'>): Card {
  return {
    title: over.id,
    subtitle: '',
    labels: [],
    series: [],
    kpis: [],
    rows: [],
    insight: '',
    insight_source: 'deterministic',
    insight_basis: [],
    caveats: [],
    has_data: true,
    empty_reason: null,
    period_scope: 'snapshot',
    meta: {},
    ...over,
  } as Card;
}

const BRIDGE_ROWS = [
  { key: 'xg_difference', label: 'xG difference', value: 1.5, kind: 'delta', start: 0, end: 1.5 },
  { key: 'finishing', label: 'Finishing', value: 0.5, kind: 'delta', start: 1.5, end: 2 },
  {
    key: 'goalkeeping_and_opposition_finishing',
    label: 'Goalkeeping and opposition finishing',
    value: -1,
    kind: 'delta',
    start: 2,
    end: 1,
  },
  { key: 'own_goals', label: 'Own goals', value: 0, kind: 'delta', start: 1, end: 1 },
  { key: 'goal_difference', label: 'Goal difference', value: 1, kind: 'total', start: 0, end: 1 },
];

describe('Waterfall', () => {
  const bridge = card({ id: 'gd_bridge', type: 'waterfall', rows: BRIDGE_ROWS });

  it('parses rows and drops one without start/end instead of guessing', () => {
    const rows = parseWaterfall(
      card({
        id: 'w',
        type: 'waterfall',
        rows: [...BRIDGE_ROWS, { key: 'bad', label: 'Bad', value: 1 }],
      }),
    );
    expect(rows).toHaveLength(5);
    expect(rows.at(-1)).toMatchObject({ kind: 'total', end: 1 });
  });

  it('wraps long labels into at most three lines', () => {
    const lines = wrapLabel('Goalkeeping and opposition finishing and more words here');
    expect(lines.length).toBeLessThanOrEqual(3);
    expect(lines.at(-1)).toMatch(/…$/);
    expect(wrapLabel('Finishing')).toEqual(['Finishing']);
  });

  it('labels the figure with the closing total and lists every step in a hidden table', () => {
    render(<Waterfall title="Goal difference bridge" rows={parseWaterfall(bridge)} />);
    expect(
      screen.getByRole('img', { name: 'Goal difference bridge: +1.0 goals in total' }),
    ).toBeInTheDocument();
    const table = screen.getByRole('table');
    expect(within(table).getAllByRole('row')).toHaveLength(6);
    expect(within(table).getByRole('row', { name: /Own goals/ })).toHaveTextContent('Own goals0.0');
  });

  it('shows the signed change and running total in a tooltip on keyboard focus', async () => {
    const user = userEvent.setup();
    render(<Waterfall title="Bridge" rows={parseWaterfall(bridge)} />);
    await user.tab();
    expect(screen.getByRole('tooltip')).toHaveTextContent(
      'xG difference: +1.5 goals, running total +1.5',
    );
    await user.keyboard('{End}');
    expect(screen.getByRole('tooltip')).toHaveTextContent('Goal difference: +1.0 goals');
  });

  it('gives each glossary step an (i) and leaves the total without one', () => {
    render(<Waterfall title="Bridge" rows={parseWaterfall(bridge)} />);
    const infos = screen.getAllByTestId('waterfall-info');
    expect(infos).toHaveLength(4);
    expect(
      within(infos[2]!).getByRole('button', {
        name: 'What is goalkeeping and opposition finishing?',
      }),
    ).toBeInTheDocument();
  });

  it('keeps the tooltip inside the card when the mark is near the left edge', async () => {
    // jsdom has no layout: give the tooltip a 224 px width inside a 400 px card.
    const proto = HTMLElement.prototype;
    const restore = [
      Object.getOwnPropertyDescriptor(proto, 'offsetParent'),
      Object.getOwnPropertyDescriptor(proto, 'clientWidth'),
      Object.getOwnPropertyDescriptor(proto, 'offsetWidth'),
    ];
    Object.defineProperty(proto, 'offsetParent', {
      configurable: true,
      get() {
        return this.parentElement;
      },
    });
    Object.defineProperty(proto, 'clientWidth', { configurable: true, get: () => 400 });
    Object.defineProperty(proto, 'offsetWidth', { configurable: true, get: () => 224 });
    try {
      const user = userEvent.setup();
      render(<Waterfall title="Bridge" rows={parseWaterfall(bridge)} />);
      await user.tab();
      const left = screen.getByRole('tooltip').style.left;
      // anchor + shift lands the tooltip's centre at half its width plus the edge gap (116 px).
      const [pct, px] = /calc\(([\d.]+)% \+ (-?[\d.]+)px\)/.exec(left)!.slice(1).map(Number);
      expect((pct! / 100) * 400 + px!).toBeCloseTo(116, 0);
    } finally {
      const names = ['offsetParent', 'clientWidth', 'offsetWidth'] as const;
      names.forEach((n, i) => {
        const d = restore[i];
        if (d) Object.defineProperty(proto, n, d);
        else delete (proto as unknown as Record<string, unknown>)[n];
      });
    }
  });

  it('turns the steps on their side in a narrow box, each bar starting where the last ended', async () => {
    // Below the fold, so nothing is drawing itself in.
    const measured = vi
      .spyOn(Element.prototype, 'getBoundingClientRect')
      .mockReturnValue(DOMRect.fromRect({ y: 5000, width: 310, height: 200 }));
    onTestFinished(() => measured.mockRestore());
    const user = userEvent.setup();
    const { container } = render(<Waterfall title="Bridge" rows={parseWaterfall(bridge)} />);
    expect(screen.getAllByRole('img')).toHaveLength(1);
    expect(screen.getByRole('img')).toHaveAttribute('viewBox', '0 0 310 250');
    const bars = [...container.querySelectorAll<SVGRectElement>('rect[data-mark]')];
    expect(bars).toHaveLength(5);
    const at = (bar: SVGRectElement, a: string) => Number(bar.getAttribute(a));
    const edges = bars.map((b) => [at(b, 'x'), at(b, 'x') + at(b, 'width')] as const);
    BRIDGE_ROWS.slice(1, -1).forEach((row, i) => {
      // A gain starts at the previous bar's end, to its right; a loss ends there.
      const start = edges[i + 1]![row.value >= 0 ? 0 : 1];
      const previous = edges[i]![BRIDGE_ROWS[i]!.value >= 0 ? 1 : 0];
      expect(start).toBeCloseTo(previous, 0);
    });
    expect(screen.getAllByTestId('waterfall-info')).toHaveLength(4);
    await user.tab();
    expect(screen.getByRole('tooltip')).toHaveTextContent(
      'xG difference: +1.5 goals, running total +1.5',
    );
  });

  it('draws every bar fully, at its exact geometry, when nothing animates', () => {
    const { container } = render(<Waterfall title="Bridge" rows={parseWaterfall(bridge)} />);
    const bars = container.querySelectorAll<SVGRectElement>('rect[data-mark]');
    expect(bars).toHaveLength(5);
    // Scale: domain -0.24..2.24 over 200 units of height, so xG difference (0 to 1.5) is 120.97 tall.
    expect(Number(bars[0]!.getAttribute('height'))).toBeCloseTo(120.968, 2);
    expect(Number(bars[0]!.getAttribute('y'))).toBeCloseTo(83.677, 2);
    // The step with no change keeps its 1.5 unit minimum height.
    expect(Number(bars[3]!.getAttribute('height'))).toBe(1.5);
    expect(bars[1]!.getAttribute('opacity')).toBe('1');
    for (const line of container.querySelectorAll('line[stroke-dasharray]')) {
      expect(line.getAttribute('opacity')).toBe('1');
    }
  });

  it('prints the sign of each bar so direction does not rely on colour', () => {
    render(<Waterfall title="Bridge" rows={parseWaterfall(bridge)} />);
    const svg = screen.getByRole('img');
    expect(svg).toHaveTextContent('-1.0');
    expect(svg).toHaveTextContent('+1.5');
  });
});

describe('SeasonGlance', () => {
  const glance = {
    wins: 23,
    draws: 12,
    losses: 3,
    gf: 68,
    ga: 36,
    xg_for: 60.4,
    xg_against: 41.2,
    top_scorer: { player_id: 5, name: 'Jamie Richard Vardy', nickname: 'Jamie Vardy', value: 24 },
    top_creator: null,
  };

  it('shows the record, goals, chances and the standout players, linked', () => {
    render(<SeasonGlance glance={glance} comp="2/27" teamId={901} />);
    const strip = screen.getByTestId('season-glance');
    expect(within(strip).getByRole('heading', { name: 'Season at a glance' })).toBeInTheDocument();
    expect(strip).toHaveTextContent('23-12-3');
    expect(strip).toHaveTextContent('68-36');
    expect(strip).toHaveTextContent('60.4-41.2');
    const scorer = within(strip).getByRole('link', { name: 'Jamie Vardy' });
    expect(scorer).toHaveAttribute('href', '/players/5?comp=2%2F27');
    expect(strip).toHaveTextContent('24 goals');
    expect(strip).toHaveTextContent('Nobody yet');
    expect(within(strip).getByRole('button', { name: 'What is xG?' })).toBeInTheDocument();
  });

  it('rolls the figures up on screen and ends them on the same text', async () => {
    onScreen = true;
    render(<SeasonGlance glance={glance} comp="2/27" teamId={901} />);

    await waitFor(() =>
      expect(screen.getAllByTestId('glance-roll').map((el) => el.textContent)).toEqual([
        '23-12-3',
        '68-36',
        '60.4-41.2',
        '24 goals',
      ]),
    );
  });
});

describe('HeadlineFigure and HeroKpis', () => {
  const kpi = (over: Record<string, unknown>) =>
    card({
      id: 'points_left',
      type: 'kpi',
      kpis: [
        {
          id: 'points_left',
          value: 4.2,
          direction: 'left_on_table',
          pts: 60,
          xpts: 64.2,
          matches: 38,
          rank_xpts: 3,
          of: 20,
          ...over,
        },
      ],
    });

  it('says points left on the table, with the evidence line', () => {
    render(<HeadlineFigure card={kpi({})} />);
    expect(screen.getByTestId('headline-figure')).toHaveTextContent('▼ -4.2 pts');
    expect(screen.getByText('Pts vs expected')).toBeInTheDocument();
    // One plain sentence of evidence, not a second and third statement of the same finding.
    expect(
      screen.getByText('60 points from chances worth 64.2 xPts; 3rd of 20 by xPts.'),
    ).toBeInTheDocument();
    expect(screen.getByTestId('headline-figure')).not.toHaveTextContent('below expectation');
    expect(screen.getByTestId('headline-figure')).not.toHaveTextContent('Season to date');
  });

  it('points up for a team ahead of expectation', () => {
    render(<HeadlineFigure card={kpi({ value: -6.04, direction: 'ahead_of_expectation' })} />);
    expect(screen.getByTestId('headline-figure')).toHaveTextContent('▲ +6.0 pts');
    expect(screen.getByTestId('headline-figure')).not.toHaveTextContent('above expectation');
  });

  it('prints only the rank on each hero tile', () => {
    render(
      <HeroKpis
        card={card({
          id: 'hero_kpis',
          type: 'kpi',
          kpis: [
            {
              id: 'ppda',
              label: 'Pressing (PPDA)',
              value: 8.123,
              unit: 'passes per action',
              rank: 1,
              of: 20,
              tone: 'positive',
              end: 'top',
            },
            {
              id: 'set',
              label: 'Share',
              value: 0.321,
              unit: 'share',
              rank: 18,
              of: 20,
              tone: 'negative',
              end: 'bottom',
            },
          ],
        })}
      />,
    );
    const tiles = screen.getByTestId('hero-kpis');
    expect(tiles).toHaveTextContent('8.12');
    expect(tiles).toHaveTextContent('1st of 20');
    expect(tiles).toHaveTextContent('32.1%');
    expect(tiles).toHaveTextContent('18th of 20');
    expect(tiles).not.toHaveTextContent('league');
    expect(tiles).not.toHaveTextContent('pressing');
  });
});

describe('XptsTable', () => {
  const rows = [
    {
      number: 1,
      match_id: 1,
      opponent: 'Beta',
      home: true,
      gf: 2,
      ga: 0,
      result: 'W',
      pts: 3,
      xpts: 2.1,
      points_left: -0.9,
    },
    {
      number: 2,
      match_id: 2,
      opponent: 'Gamma',
      home: false,
      gf: 0,
      ga: 1,
      result: 'L',
      pts: 0,
      xpts: 1.8,
      points_left: 1.8,
    },
  ];
  const xcard = card({
    id: 'xpts_by_match',
    type: 'table',
    rows,
    kpis: [{ id: 'window_points_left', label: 'Points left on the table (last 5)', value: 0.9 }],
    meta: { dropoffs: [{ label: '#2' }] },
  });

  it('reads the dropped match numbers from the flags', () => {
    expect([...dropoffNumbers(xcard)]).toEqual([2]);
  });

  it('shows signed points versus expected (positive = over-performance) and marks the flagged drop with a word', () => {
    render(<XptsTable card={xcard} />);
    const table = screen.getByTestId('xpts-table');
    const [, first, second] = within(table).getAllByRole('row');
    expect(first).toHaveTextContent('Beta (H)');
    expect(first).toHaveTextContent('▲ +0.90');
    expect(second).toHaveTextContent('▼ -1.80');
    // The chip pictures the letter; the row still reads "2-0 (W)" to assistive tech.
    expect(first).toHaveTextContent('W2-0 (W)');
    expect(within(first!).getByTestId('result-chip')).toHaveTextContent('W');
    expect(within(first!).getByText('(W)')).toHaveClass('sr-only');
    expect(second).toHaveTextContent('drop');
    expect(first).not.toHaveTextContent('drop');
    expect(screen.getByText(/Last 5: -0\.9 pts vs expected/)).toBeInTheDocument();
    expect(screen.queryByText(/left on the table/i)).toBeNull();
    expect(screen.getByRole('columnheader', { name: 'Pts vs exp.' })).toBeInTheDocument();
  });
});

describe('ResultChip', () => {
  it('shows the result letter as a picture and leaves the words to the row', () => {
    render(<ResultChip result="W" />);
    const chip = screen.getByTestId('result-chip');
    expect(chip).toHaveTextContent('W');
    expect(chip).toHaveAttribute('aria-hidden', 'true');
    expect(chip.className).toContain('text-success');
  });

  it('colours a draw and a defeat differently from a win', () => {
    render(
      <>
        <ResultChip result="D" />
        <ResultChip result="L" />
      </>,
    );
    const [d, l] = screen.getAllByTestId('result-chip');
    expect(d!.className).toContain('text-warn');
    expect(l!.className).toContain('text-danger');
  });
});

describe('WeakPositions', () => {
  const wcard = card({
    id: 'weak_positions',
    type: 'bar',
    rows: [
      {
        position_group: 'CB',
        label: 'Centre-back',
        weighted_percentile: 12.4,
        minutes: 3100,
        status: 'weak',
        outlier: true,
        search: { pos: 'CB' },
      },
      {
        position_group: 'ST',
        label: 'Striker',
        weighted_percentile: 81,
        minutes: 2000,
        status: 'strong',
        outlier: false,
        search: { pos: 'ST' },
      },
    ],
  });

  it('links each group to the player search pre-filtered to it', () => {
    render(<WeakPositions card={wcard} comp="2_27" />);
    expect(screen.getByRole('link', { name: /Centre-back players/ })).toHaveAttribute(
      'href',
      '/?pos=CB&comp=2_27',
    );
    expect(screen.getByRole('link', { name: /Striker players/ })).toHaveAttribute(
      'href',
      '/?pos=ST&comp=2_27',
    );
    expect(screen.getByText('Weak')).toBeInTheDocument();
    expect(screen.getByText('Stands out from the squad')).toBeInTheDocument();
  });
});

describe('WeakPositions targets', () => {
  const tcard = card({
    id: 'weak_positions',
    type: 'bar',
    rows: [
      {
        position_group: 'CB',
        label: 'Centre-back',
        weighted_percentile: 12.4,
        minutes: 3100,
        status: 'weak',
        search: { pos: 'CB' },
        targets: [
          {
            player_id: 9,
            name: 'Ana Silva',
            team: 'Rovers',
            weighted_percentile: 88.2,
            minutes: 2500,
            role_label: 'Ball-playing CB',
          },
          { player_id: 'bad', name: 'No Id', weighted_percentile: 70 },
        ],
      },
      {
        position_group: 'ST',
        label: 'Striker',
        weighted_percentile: 81,
        minutes: 2000,
        status: 'strong',
        search: { pos: 'ST' },
      },
    ],
  });

  it("lists a weak group's targets with team, role and a profile link, and none for other groups", () => {
    render(<WeakPositions card={tcard} comp="2_27" />);
    const lists = screen.getAllByTestId('position-targets');
    expect(lists).toHaveLength(1);
    expect(within(lists[0]!).getByRole('link', { name: 'Ana Silva' })).toHaveAttribute(
      'href',
      '/players/9?comp=2_27',
    );
    expect(lists[0]).toHaveTextContent('Rovers');
    expect(lists[0]).toHaveTextContent('Ball-playing CB');
    expect(lists[0]).toHaveTextContent('88th percentile · 2500 min');
    expect(lists[0]).not.toHaveTextContent('No Id');
  });
});

describe('WeakPositions player types', () => {
  const player = (id: number, name: string, type_label: string, score: number) => ({
    player_id: id,
    name,
    team: 'Rovers',
    weighted_percentile: score,
    minutes: 2000,
    role_label: null,
    type_id: type_label.toLowerCase().replaceAll(' ', '-'),
    type_label,
  });
  const search = { pos: 'ST', weights: 'np_goals:3,npxg:3', minMinutes: 900 };
  const typed = (targets: unknown[], meta: Record<string, unknown>) =>
    card({
      id: 'weak_positions',
      type: 'bar',
      meta,
      rows: [
        {
          position_group: 'ST',
          label: 'Striker',
          weighted_percentile: 12,
          minutes: 3100,
          status: 'weak',
          search: { pos: 'ST' },
          targets,
          types: [
            {
              id: 'poacher',
              label: 'Poacher',
              search: { ...search, profile: 'poacher', min: 'box_touches:50' },
              players: [player(1, 'Finn Sharp', 'Poacher', 90)],
              empty_reason: null,
            },
            {
              id: 'pressing-forward',
              label: 'Pressing forward',
              search: { ...search, profile: 'pressing-forward', min: null },
              players: [],
              empty_reason: 'No player meets this type.',
            },
          ],
        },
      ],
    });
  const equal = [
    {
      player_id: 5,
      name: 'Equal Average',
      team: 'Town',
      weighted_percentile: 70,
      minutes: 1800,
      role_label: null,
    },
  ];

  it('shows the equal average first, then a chosen type with its search', async () => {
    const user = userEvent.setup();
    render(<WeakPositions card={typed(equal, { target_rule: 'all_round' })} comp="2_27" />);
    const list = screen.getByTestId('position-targets');
    expect(within(list).getByRole('button', { name: 'All-round' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(list).toHaveTextContent('Equal Average');
    expect(list).not.toHaveTextContent('Finn Sharp');

    within(list).getByRole('button', { name: 'Poacher' }).focus();
    await user.keyboard('{Enter}');
    expect(within(list).getByRole('link', { name: 'Finn Sharp' })).toBeInTheDocument();
    expect(list).toHaveTextContent('Type score 90 · 2000 min');
    expect(list).not.toHaveTextContent('Equal Average');
    const link = within(list).getByRole('link', { name: 'Open the poacher search' });
    const query = new URL(link.getAttribute('href')!, 'http://x').searchParams;
    expect(Object.fromEntries(query)).toEqual({
      pos: 'ST',
      comp: '2_27',
      profile: 'poacher',
      weights: 'np_goals:3,npxg:3',
      min: 'box_touches:50',
      minMinutes: '900',
    });
  });

  it('says why a type lists nobody', async () => {
    const user = userEvent.setup();
    render(<WeakPositions card={typed(equal, { target_rule: 'all_round' })} comp="2_27" />);
    await user.click(screen.getByRole('button', { name: 'Pressing forward' }));
    expect(screen.getByTestId('position-targets')).toHaveTextContent('No player meets this type.');
  });

  it("names each player's type when the first list is the mix of types", () => {
    const mix = [player(1, 'Finn Sharp', 'Poacher', 90)];
    render(<WeakPositions card={typed(mix, { target_rule: 'by_type' })} comp="2_27" />);
    const list = screen.getByTestId('position-targets');
    expect(within(list).getByRole('button', { name: 'Mix of types' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(list).toHaveTextContent('Type: Poacher');
    expect(list).toHaveTextContent('best place in any type');
  });
});

describe('ActionsPanel', () => {
  const action = {
    fingerprint: 'weak_position:1:2_27:CB',
    evidence_hash: 'abcdef012345',
    rule: 'weak_position',
    tone: 'risk',
    title: 'Strengthen centre-back',
    detail: 'The centre-backs rank in the bottom third.',
    evidence: [
      {
        card_id: 'weak_positions',
        label: 'Centre-back percentile',
        value: 12.4,
        unit: 'percentile',
      },
    ],
    cta: { kind: 'search', params: { pos: 'CB' } },
  };
  const acard = card({
    id: 'actions',
    type: 'table',
    rows: [action, { tone: 'bogus', title: 'x', fingerprint: 'y' }],
  });

  it('drops malformed rows', () => {
    expect(parseActions(acard)).toHaveLength(1);
  });

  it('links evidence to its card and offers the pre-filtered search', () => {
    render(
      <ActionsPanel
        card={acard}
        comp="2_27"
        evidenceHref={(id) => `/teams/1?tab=insights#card-${id}`}
      />,
    );
    expect(screen.getByText('Address')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See evidence' })).toHaveAttribute(
      'href',
      '/teams/1?tab=insights#card-weak_positions',
    );
    expect(screen.getByRole('link', { name: 'Scout players' })).toHaveAttribute(
      'href',
      '/?pos=CB&comp=2_27',
    );
    expect(screen.getByText(/saved in this browser only/)).toBeInTheDocument();
  });
});

describe('ActionsPanel feedback', () => {
  const row = {
    fingerprint: 'finishing_regression:1:2_27',
    evidence_hash: 'h1',
    rule: 'finishing_regression',
    tone: 'risk',
    title: 'Finishing is above the chances',
    detail: 'Scored more than the shots were worth.',
    impact: 6.2,
    why: '6.2 goals come from finishing rather than chance quality.',
    evidence: [
      { card_id: 'gd_bridge', label: 'Finishing vs xG', value: 6.2, unit: 'goals' },
      { card_id: 'gd_bridge', label: 'xG difference', value: 4, unit: 'goals' },
    ],
    cta: null,
  };
  const fcard = card({ id: 'actions', type: 'table', rows: [row] });

  it('shows the why and keeps impact on the parsed row', () => {
    expect(parseActions(fcard)[0]).toMatchObject({ impact: 6.2, why: row.why });
    render(<ActionsPanel card={fcard} comp="2_27" evidenceHref={() => '#'} />);
    expect(screen.getByTestId('action-why')).toHaveTextContent('6.2 goals come from finishing');
  });

  it('hides a thumbs-downed action under "Hidden by you" and shows it again on request', async () => {
    const { actionFeedbackStore, setVote } = await import('@/lib/storage/action-feedback-store');
    const { act } = await import('@testing-library/react');
    const user = (await import('@testing-library/user-event')).default;
    render(<ActionsPanel card={fcard} comp="2_27" evidenceHref={() => '#'} />);
    await user.click(
      screen.getByRole('button', { name: /Hide "Finishing is above the chances" as not useful/ }),
    );
    expect(screen.queryByTestId('actions-list')?.children.length ?? 0).toBe(0);
    expect(screen.getByText('Hidden by you (1)')).toBeInTheDocument();
    expect(screen.getByTestId('hidden-actions')).toHaveTextContent(
      'Finishing is above the chances',
    );
    await user.click(screen.getByRole('button', { name: 'Show again' }));
    expect(screen.getByTestId('actions-list').children).toHaveLength(1);
    act(() => actionFeedbackStore.update((d) => setVote(d, row.fingerprint, null)));
  });

  it('marks a thumbs-up without hiding the action', async () => {
    const { actionFeedbackStore, setVote } = await import('@/lib/storage/action-feedback-store');
    const { act } = await import('@testing-library/react');
    const user = (await import('@testing-library/user-event')).default;
    render(<ActionsPanel card={fcard} comp="2_27" evidenceHref={() => '#'} />);
    const up = screen.getByRole('button', { name: /as useful/ });
    await user.click(up);
    expect(up).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('actions-list').children).toHaveLength(1);
    act(() => actionFeedbackStore.update((d) => setVote(d, row.fingerprint, null)));
  });
});

describe('team URL helpers', () => {
  it('omits defaults and parses unknown values to the default', () => {
    expect(teamHref(7, { comp: '2_27', tab: 'overview', window: 'last_5' })).toBe(
      '/teams/7?comp=2_27',
    );
    expect(
      teamHref(7, { comp: '2_27', tab: 'insights', window: 'season', hash: 'card-actions' }),
    ).toBe('/teams/7?comp=2_27&tab=insights&window=season#card-actions');
    expect(parseTab('nope')).toBe('overview');
    expect(parseTab(['whatif'])).toBe('whatif');
    expect(parseWindow(undefined)).toBe('last_5');
    expect(searchHref({ pos: 'CB' })).toBe('/?pos=CB');
  });
});

describe('TeamCards', () => {
  const dashboard = (over: Partial<Dashboard> = {}): Dashboard =>
    ({
      view: 'team',
      charts: [
        card({
          id: 'points_left',
          type: 'kpi',
          kpis: [{ value: 3, direction: 'left_on_table', pts: 50, xpts: 53, matches: 30, of: 20 }],
        }),
        card({
          id: 'hero_kpis',
          type: 'kpi',
          has_data: false,
          empty_reason: 'No league rank is available.',
        }),
        card({ id: 'gd_bridge', type: 'waterfall', rows: BRIDGE_ROWS }),
        card({ id: 'xpts_by_match', type: 'table', rows: [] }),
      ],
      failed_charts: [],
      period_applied_to: 1,
      ...over,
    }) as unknown as Dashboard;

  function renderCards(tab: 'overview' | 'insights' = 'overview') {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
      <QueryClientProvider client={client}>
        <TeamCards teamId={1} comp="2_27" window="last_5" tab={tab} dataVersion="dv1" />
      </QueryClientProvider>,
    );
  }

  beforeEach(() => vi.restoreAllMocks());

  it('renders each card in its own state: ready, empty with a reason, and failed with retry', async () => {
    const spy = vi.spyOn(api, 'fetchTeamDashboard').mockResolvedValue(
      dashboard({
        failed_charts: ['xpts_by_match'],
        charts: dashboard().charts.filter((c) => c.id !== 'xpts_by_match'),
      }),
    );
    renderCards();
    expect(screen.getAllByRole('status', { name: 'Loading card' }).length).toBeGreaterThan(0);
    await waitFor(() =>
      expect(screen.getByTestId('card-gd_bridge')).toHaveAttribute('data-state', 'ready'),
    );
    expect(screen.queryByTestId('headline-figure')).not.toBeInTheDocument();
    expect(screen.getByRole('img', { name: /in total/ })).toBeInTheDocument();
    const failed = screen.getByTestId('card-xpts_by_match');
    expect(failed).toHaveAttribute('data-state', 'failed');
    await userEvent.click(within(failed).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(2));
    expect(spy).toHaveBeenCalledWith(1, '2_27', 'last_5');
  });

  it('shows every card as failed with retry when the request fails', async () => {
    vi.spyOn(api, 'fetchTeamDashboard').mockRejectedValue(new api.ApiError('down', 500));
    renderCards();
    await waitFor(() =>
      expect(screen.getByTestId('card-gd_bridge')).toHaveAttribute('data-state', 'failed'),
    );
    expect(screen.getAllByRole('button', { name: 'Try again' })).toHaveLength(2);
  });

  it('shows only the cards of the insights tab there', async () => {
    vi.spyOn(api, 'fetchTeamDashboard').mockResolvedValue(dashboard());
    renderCards('insights');
    await waitFor(() =>
      expect(screen.getByTestId('card-weak_positions')).toHaveAttribute('data-state', 'missing'),
    );
    expect(screen.queryByTestId('card-gd_bridge')).not.toBeInTheDocument();
  });
});

describe('ActionsPanel dispositions', () => {
  const base = {
    fingerprint: 'weak_position:1:2_27:CB',
    evidence_hash: 'hash-1',
    rule: 'weak_position',
    tone: 'risk',
    title: 'Strengthen centre-back',
    detail: 'Weak.',
    evidence: [],
    cta: null,
  };
  const mk = (hash: string) =>
    card({ id: 'actions', type: 'table', rows: [{ ...base, evidence_hash: hash }] });

  it('moves a dismissed action to the handled list, and brings it back when its evidence changes', async () => {
    const { shortlistStore, setDisposition } = await import('@/lib/storage/shortlist-store');
    const { act } = await import('@testing-library/react');
    const user = (await import('@testing-library/user-event')).default;
    const view = render(<ActionsPanel card={mk('hash-1')} comp="2_27" evidenceHref={() => '#'} />);
    await user.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByRole('button', { name: 'Dismiss' })).not.toBeInTheDocument();
    expect(screen.getByTestId('handled-actions')).toHaveTextContent('Dismissed');
    view.rerender(<ActionsPanel card={mk('hash-2')} comp="2_27" evidenceHref={() => '#'} />);
    expect(screen.getByRole('button', { name: 'Dismiss' })).toBeInTheDocument();
    expect(screen.getByText(/have changed since you handled it/)).toBeInTheDocument();
    act(() => shortlistStore.update((d) => setDisposition(d, base.fingerprint, 'hash-2', null)));
  });
});

describe('TeamCards with a server dashboard', () => {
  it('uses the dashboard handed over by the page without refetching', () => {
    const spy = vi.spyOn(api, 'fetchTeamDashboard');
    const initial = {
      view: 'team',
      charts: [card({ id: 'gd_bridge', type: 'waterfall', rows: BRIDGE_ROWS })],
      failed_charts: [],
      period_applied_to: 1,
    } as unknown as Dashboard;
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <TeamCards
          teamId={1}
          comp="2_27"
          window="last_5"
          tab="overview"
          dataVersion="dv1"
          initialDashboard={initial}
        />
      </QueryClientProvider>,
    );
    expect(screen.getByTestId('card-gd_bridge')).toHaveAttribute('data-state', 'ready');
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('TeamHero and WhatIfPanel', () => {
  it('shows the hero figure and links what-if to the squad lab with the team chosen', () => {
    const dash = {
      view: 'team',
      charts: [
        card({
          id: 'points_left',
          type: 'kpi',
          insight: 'Synthetic won 60 points.',
          kpis: [
            {
              id: 'points_left',
              value: -13.1,
              direction: 'ahead_of_expectation',
              pts: 71,
              xpts: 57.9,
              matches: 38,
              of: 20,
            },
          ],
        }),
      ],
      failed_charts: [],
      period_applied_to: 1,
    } as unknown as Dashboard;
    const header = {
      team_id: 9,
      name: 'Synthetic FC',
      comp_season: '2_27',
      competition_name: 'League',
      season_name: '2015/2016',
      matches: 38,
      rank: 1,
      teams: 20,
      caveats: [],
      seasons: [],
      glance: {
        wins: 20,
        draws: 10,
        losses: 8,
        gf: 60,
        ga: 40,
        xg_for: 55,
        xg_against: 42,
        top_scorer: null,
        top_creator: null,
      },
    };
    render(
      <>
        <TeamHero header={header} dashboard={dash} compName="League 2015/2016" />
        <WhatIfPanel teamId={9} comp="2_27" />
      </>,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Synthetic FC' })).toBeInTheDocument();
    expect(screen.queryByText('Synthetic won 60 points.')).not.toBeInTheDocument();
    expect(screen.getByTestId('headline-figure')).toHaveTextContent('▲ +13.1 pts');
    expect(screen.getByRole('link', { name: 'Open in Squad lab' })).toHaveAttribute(
      'href',
      '/squad-lab?team=9&comp=2_27',
    );
  });
});

describe('PtsVsExpected', () => {
  it('reads positive as over-performance with an arrow and sign, negative as under', () => {
    render(
      <>
        <PtsVsExpected value={15.2} />
        <PtsVsExpected value={-4} />
      </>,
    );
    expect(screen.getByText('+15.2').parentElement).toHaveTextContent('▲ +15.2');
    expect(screen.getByText('-4.0').parentElement).toHaveTextContent('▼ -4.0');
  });
});

describe('LeagueTable', () => {
  const row = (over: Partial<api.LeagueRow>) =>
    ({
      team_id: 1,
      name: 'Alpha',
      rank: 1,
      matches: 38,
      pts: 80,
      xpts: 70.4,
      points_left: -9.6,
      gd: 40,
      xgd: 31.25,
      high_turnovers_per_match: 6.5,
      ...over,
    }) as api.LeagueRow;
  const table = (rows: api.LeagueRow[]) =>
    ({
      comp_season: '2/27',
      competition_name: 'League',
      season_name: '2015/16',
      rows,
    }) as api.LeagueTable;

  it('shows high turnovers per match after xGD, a dash when there is no figure', () => {
    render(
      <LeagueTable
        table={table([
          row({}),
          row({ team_id: 2, name: 'Beta', rank: 2, high_turnovers_per_match: null }),
        ])}
      />,
    );
    expect(screen.getByRole('columnheader', { name: /High turnovers/ })).toBeInTheDocument();
    const [alpha, beta] = screen.getAllByTestId('team-row');
    const cells = (tr: HTMLElement) => within(tr).getAllByRole('cell');
    expect(cells(alpha as HTMLElement).at(-1)).toHaveTextContent('6.5');
    expect(cells(alpha as HTMLElement).at(-2)).toHaveTextContent('+31.3');
    expect(cells(beta as HTMLElement).at(-1)).toHaveTextContent('–');
  });

  it('keeps every row, link and existing figure', () => {
    render(<LeagueTable table={table([row({})])} />);
    expect(screen.getByRole('link', { name: 'Alpha' })).toHaveAttribute(
      'href',
      teamHref(1, { comp: '2/27' }),
    );
    expect(screen.getByTestId('team-row')).toHaveTextContent('80');
    expect(screen.getByTestId('team-row')).toHaveTextContent('70.4');
    expect(screen.getByText('9.6 points above expected')).toBeInTheDocument();
  });

  it('draws the diverging bar at its resting width even with motion off', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    const { container } = render(<DivergingBar value={5} max={10} />);
    const bar = container.querySelector('[style*="width"]') as HTMLElement;
    expect(bar.style.width).toBe('25%');
  });
});

describe('TeamTabs', () => {
  it('marks the active tab with the handle underline and aria-current', () => {
    render(<TeamTabs teamId={1} comp="2/27" tab="insights" />);
    const active = screen.getByRole('link', { current: 'page' });
    expect(active.className).toContain('border-[var(--handle)]');
    expect(screen.getAllByRole('link')).toHaveLength(4);
  });
});

describe('WeakPositions position ratings', () => {
  const rated = (id: number, name: string, group: string, pool: string, score: number) => ({
    player_id: id,
    name,
    team: 'Rovers',
    weighted_percentile: score,
    minutes: 2000,
    role_label: null,
    rating_group: group,
    pool_label: pool,
  });
  const six = rated(1, 'Six One', 'MID6', '36 holding midfielders', 90);
  const eight = rated(2, 'Eight One', 'MID8', '31 box-to-box or playmaker midfielders', 85);
  const midfield = card({
    id: 'weak_positions',
    type: 'bar',
    meta: { target_rule: 'all_round' },
    rows: [
      {
        position_group: 'DM_CM',
        label: 'Midfield',
        weighted_percentile: 31.4,
        minutes: 3100,
        status: 'weak',
        basis: 'rating',
        pool_label: '36 holding midfielders and 31 box-to-box or playmaker midfielders',
        search: { pos: 'DM_CM' },
        targets: [six, eight],
        rating_lists: [
          { rating_group: 'MID6', label: 'Holding midfielder (6)', players: [six] },
          { rating_group: 'MID8', label: 'Box-to-box or playmaker (8)', players: [eight] },
        ],
      },
    ],
  });

  it('words the group as a rating, never as a percentile', () => {
    render(<WeakPositions card={midfield} comp="2_27" />);
    const list = screen.getByTestId('weak-positions');
    expect(list).toHaveTextContent('Rating 31 · 3100 min');
    expect(list).toHaveTextContent('Rated among 36 holding midfielders and 31 box-to-box');
    expect(list).not.toHaveTextContent('percentile');
    expect(screen.getByRole('meter', { name: 'Midfield' })).toHaveAttribute(
      'aria-valuetext',
      'Rating 31 · 3100 min',
    );
    expect(screen.getByTestId('weak-explain')).toHaveTextContent('out of 100, not a percentile');
  });

  it('lists the 6s and the 8s apart, each with its pool', () => {
    render(<WeakPositions card={midfield} comp="2_27" />);
    const sixes = screen.getByRole('list', { name: 'Holding midfielder (6)' });
    expect(sixes).toHaveTextContent('Six One');
    expect(sixes).toHaveTextContent('Rating 90 · 2000 min');
    expect(sixes).not.toHaveTextContent('Eight One');
    expect(screen.getByRole('list', { name: 'Box-to-box or playmaker (8)' })).toHaveTextContent(
      'Eight One',
    );
    expect(screen.getByText('Rated among 36 holding midfielders')).toBeInTheDocument();
  });
});
