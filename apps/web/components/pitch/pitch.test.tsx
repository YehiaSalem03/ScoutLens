import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { strings } from '@/lib/strings';
import { makeCard } from '@/test/factories';
import { CardVisual } from '../cards/CardVisual';
import { DefensiveMap } from './DefensiveMap';
import { Heatmap } from './Heatmap';
import { PassMap } from './PassMap';
import { PercentileBar } from '@/components/ui/PercentileBar';
import { Radar } from './Radar';
import { classifyShot, readBins, readPasses, readShots } from './parse';
import { ShotMap, shotRadius } from './ShotMap';
import { cumulativeXg, XgTimeline } from './XgTimeline';

/** jsdom has no IntersectionObserver. Nothing scrolls into view unless a test sets `onScreen`. */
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

const shot = (o: Record<string, unknown> = {}) => ({
  event_id: 's1',
  minute: 12,
  x: 108,
  y: 40,
  xg: 0.25,
  outcome: 'Saved',
  is_goal: false,
  is_penalty: false,
  body_part: 'Right Foot',
  ...o,
});

describe('parse', () => {
  it('drops malformed rows instead of throwing', () => {
    expect(readShots([shot(), { x: 'a', y: 1 }, { x: 200, y: 10 }])).toHaveLength(1);
  });
  it('treats a pass with no outcome as complete', () => {
    const [p] = readPasses([
      { x: 10, y: 10, end_x: 40, end_y: 20, outcome: null, is_progressive: true },
    ]);
    expect(p?.complete).toBe(true);
    expect(p?.progressive).toBe(true);
  });
  it('reads the reasons behind a shot and shrugs off unreadable ones', () => {
    const why = JSON.stringify({
      base: 0.06,
      top: [
        { f: 'distance', label: 'Distance to goal', v: 9.7, c: 0.46 },
        { f: 'body_part', label: 'Body part', v: 'Head', c: -0.4 },
        { f: 'bad' },
      ],
    });
    const [s, broken] = readShots([shot({ xgot: 0.4, xg_why: why }), shot({ xg_why: '{nope' })]);
    expect(s?.xgot).toBeCloseTo(0.4);
    expect(s?.reasons?.map((r) => [r.label, r.pull > 0])).toEqual([
      ['Distance to goal', true],
      ['Body part', false],
    ]);
    expect(broken?.reasons).toBeNull();
    expect(broken?.xgot).toBeNull();
  });
  it('writes the reasons into the tooltip text', () => {
    const text = strings.pitch.shotTooltip({
      minute: 12,
      xg: 0.25,
      outcome: 'Saved',
      extra: '',
      xgot: 0.4,
      reasons: [
        { label: 'Distance to goal', value: 9.7, pull: 0.46 },
        { label: 'Body part', value: 'Head', pull: -0.4 },
      ],
    });
    expect(text).toContain('0.40 post-shot xG');
    expect(text).toContain('distance to goal raises it, body part (head) lowers it');
  });
  it('classifies shot outcomes', () => {
    expect(classifyShot('Goal', false)).toBe('goal');
    expect(classifyShot('Saved', true)).toBe('goal');
    expect(classifyShot('Saved', false)).toBe('on_target');
    expect(classifyShot('Blocked', false)).toBe('blocked');
    expect(classifyShot('Off T', false)).toBe('off_target');
  });
  it('ignores bins outside the grid and empty bins', () => {
    const bins = readBins(
      [
        { bx: 0, by: 0, touches: 3 },
        { bx: 99, by: 0, touches: 3 },
        { bx: 1, by: 1, touches: 0 },
      ],
      {
        cols: 24,
        rows: 16,
      },
    );
    expect(bins).toEqual([{ bx: 0, by: 0, touches: 3 }]);
  });
});

describe('ShotMap', () => {
  it('has an aria-label summary and a data table', () => {
    render(
      <ShotMap
        rows={[shot(), shot({ event_id: 's2', outcome: 'Goal', is_goal: true, xg: 0.5 })]}
      />,
    );
    expect(screen.getByRole('img', { name: /2 shots, 1 goal, 0\.75 xG/ })).toBeInTheDocument();
    expect(screen.getAllByRole('row')).toHaveLength(3);
  });

  it('shows a tooltip when a mark takes keyboard focus and moves with the arrow keys', async () => {
    const user = userEvent.setup();
    render(
      <ShotMap
        rows={[shot(), shot({ event_id: 's2', minute: 44, xg: 0.1, outcome: 'Blocked' })]}
      />,
    );
    await user.tab();
    // Biggest chance is drawn (and focused) first.
    expect(screen.getByRole('tooltip')).toHaveTextContent("12' Saved");
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tooltip')).toHaveTextContent("44' Blocked");
  });

  it('sizes marks by the square root of xG with a visible floor', () => {
    expect(shotRadius(0.25)).toBeCloseTo(2, 5);
    expect(shotRadius(0)).toBeGreaterThan(0.5);
    expect(shotRadius(null)).toBeGreaterThan(0.5);
  });

  it('draws with no rows without crashing', () => {
    render(<ShotMap rows={[]} />);
    expect(screen.getByRole('img', { name: /0 shots/ })).toBeInTheDocument();
  });
});

describe('PassMap', () => {
  const rows = [
    {
      event_id: 'p1',
      minute: 3,
      x: 40,
      y: 40,
      end_x: 80,
      end_y: 30,
      outcome: null,
      is_progressive: true,
      xt_added: 0.02,
    },
    {
      event_id: 'p2',
      minute: 5,
      x: 20,
      y: 40,
      end_x: 25,
      end_y: 30,
      outcome: 'Incomplete',
      is_progressive: false,
      xt_added: 0,
    },
  ];
  it('labels the counts and focuses a pass with a tooltip', async () => {
    const user = userEvent.setup();
    render(<PassMap rows={rows} />);
    expect(screen.getByRole('img', { name: /2 passes, 1 progressive/ })).toBeInTheDocument();
    await user.tab(); // the progressive-only checkbox comes first
    await user.tab();
    expect(screen.getByRole('tooltip')).toHaveTextContent("3' pass, complete, progressive");
  });
  it('can show progressive passes only', async () => {
    const user = userEvent.setup();
    render(<PassMap rows={rows} />);
    await user.click(screen.getByRole('checkbox'));
    expect(screen.getByRole('img', { name: /1 pass, 1 progressive/ })).toBeInTheDocument();
  });
});

describe('PassMap drawing in', () => {
  const pass = (i: number, o: Record<string, unknown> = {}) => ({
    event_id: `p${i}`,
    minute: i,
    x: 40,
    y: 20 + (i % 30),
    end_x: 80,
    end_y: 30,
    outcome: null,
    is_progressive: false,
    xt_added: 0,
    ...o,
  });
  const visible = (c: HTMLElement) => [...c.querySelectorAll('g.outline-none > line:first-child')];

  it('rests on whole lines with their arrowheads and the incomplete one still dashed', () => {
    const { container } = render(
      <PassMap rows={[pass(1), pass(2, { outcome: 'Incomplete' }), pass(3)]} />,
    );
    const [a, b, c] = visible(container);
    for (const l of [a, b, c]) expect(l).toHaveAttribute('marker-end');
    expect(a).not.toHaveAttribute('stroke-dasharray');
    expect(a).not.toHaveAttribute('stroke-dashoffset');
    expect(b).toHaveAttribute('stroke-dasharray', '1.2 0.9');
    expect(c).not.toHaveAttribute('pathLength');
  });

  it('chalks the passes in one after the other, at most 150, and ends on the full drawing', async () => {
    onScreen = true;
    const rows = Array.from({ length: 160 }, (_, i) => pass(i));
    const { container } = render(<PassMap rows={rows} />);
    const drawn = () =>
      visible(container)
        .slice(0, 150)
        .filter((l) => l.hasAttribute('marker-end'));
    // The first 150 start empty; the 10 past the cap are there from the first frame.
    await waitFor(() => expect(drawn()).toHaveLength(0));
    expect(visible(container)).toHaveLength(160);
    for (const l of visible(container).slice(150)) expect(l).toHaveAttribute('marker-end');
    await waitFor(() => expect(drawn().length).toBeGreaterThan(0));
    expect(drawn().length).toBeLessThan(150);
    await waitFor(() => expect(drawn()).toHaveLength(150), { timeout: 3000 });
    expect(container.querySelectorAll('[stroke-dasharray]')).toHaveLength(0);
  });
});

describe('Heatmap fading in', () => {
  const rows = [
    { bx: 12, by: 8, touches: 9 },
    { bx: 0, by: 0, touches: 9 },
    { bx: 23, by: 15, touches: 4 },
  ];
  const opacities = (c: HTMLElement) =>
    [...c.querySelectorAll('rect[fill-opacity]')]
      .filter((r) => r.getAttribute('fill') === 'var(--chart-1)')
      .map((r) => Number(r.getAttribute('fill-opacity')));

  it('rests on each cell at its own opacity', () => {
    const { container } = render(<Heatmap rows={rows} />);
    expect(opacities(container)).toEqual([0.95, 0.95, 0.1 + (0.95 - 0.1) * (2 / 3)]);
  });

  it('fades in from the centre outward and ends on the same opacities', async () => {
    const rest = opacities(render(<Heatmap rows={rows} />).container);
    document.body.innerHTML = '';
    onScreen = true;
    const { container } = render(<Heatmap rows={rows} />);
    // Starts empty, then the centre cell shows before the equally busy corner one does.
    await waitFor(() => expect(opacities(container)[0]).toBeLessThan(0.95));
    await waitFor(() => {
      const [centre = 0, corner = 0] = opacities(container);
      expect(centre).toBeGreaterThan(corner);
    });
    await waitFor(() => expect(opacities(container)).toEqual(rest), { timeout: 3000 });
  });
});

describe('Heatmap', () => {
  it('summarises touches and shows the count on focus', async () => {
    const user = userEvent.setup();
    render(
      <Heatmap
        rows={[
          { bx: 20, by: 8, touches: 7 },
          { bx: 2, by: 3, touches: 1 },
        ]}
      />,
    );
    expect(screen.getByRole('img', { name: 'Touch heatmap: 8 touches' })).toBeInTheDocument();
    await user.tab();
    expect(screen.getByRole('tooltip')).toHaveTextContent('7 touches');
  });
});

describe('DefensiveMap', () => {
  it('labels and describes an action on focus', async () => {
    const user = userEvent.setup();
    render(
      <DefensiveMap
        rows={[
          {
            event_id: 'd1',
            minute: 70,
            x: 30,
            y: 20,
            type: 'Interception',
            outcome: 'Success In Play',
          },
        ]}
      />,
    );
    expect(screen.getByRole('img', { name: /1 marked on the pitch/ })).toBeInTheDocument();
    await user.tab();
    expect(screen.getByRole('tooltip')).toHaveTextContent("70' Interception, success in play");
  });
});

describe('Radar', () => {
  const axes = ['Goals', 'Shots', 'Passes', 'Tackles'];
  it('labels the polygon and describes a vertex on focus', async () => {
    const user = userEvent.setup();
    render(
      <Radar
        title="Season radar"
        axes={axes}
        series={[{ name: 'A Player', values: [90, 40, null, 10] }]}
      />,
    );
    expect(
      screen.getByRole('img', { name: /Season radar: A Player across 4 metrics/ }),
    ).toBeInTheDocument();
    await user.tab();
    expect(screen.getByRole('tooltip')).toHaveTextContent('A Player, Goals: 90th percentile');
    await user.keyboard('{End}');
    expect(screen.getByRole('tooltip')).toHaveTextContent('Tackles: 10th percentile');
  });
  it('overlays at most three players and states a missing value', () => {
    const s = (name: string) => ({ name, values: [10, 20, 30, null] });
    render(<Radar title="Compare" axes={axes} series={[s('A'), s('B'), s('C'), s('D')]} />);
    const table = screen.getByRole('table');
    expect(within(table).getAllByRole('columnheader')).toHaveLength(4);
    expect(within(table).getAllByText('n/a').length).toBe(3);
  });
});

describe('XgTimeline', () => {
  it('accumulates xG in minute order', () => {
    const steps = cumulativeXg([
      { minute: 30, xg: 0.3 },
      { minute: 10, xg: 0.1, isGoal: true },
    ]);
    expect(steps.map((s) => s.total)).toEqual([0.1, 0.4]);
    expect(steps[0]?.isGoal).toBe(true);
  });
  it('summarises both teams and shows a goal marker tooltip on focus', async () => {
    const user = userEvent.setup();
    render(
      <XgTimeline
        series={[
          { name: 'Home', shots: [{ minute: 10, xg: 0.5, isGoal: true }] },
          { name: 'Away', shots: [{ minute: 55, xg: 0.2 }] },
        ]}
      />,
    );
    expect(screen.getByRole('img', { name: /Home 0\.50, Away 0\.20/ })).toBeInTheDocument();
    await user.tab();
    expect(screen.getByRole('tooltip')).toHaveTextContent("Home: 10' goal, 0.50 xG");
  });
});

describe('PercentileBar', () => {
  it('prints the number next to the bar', () => {
    render(<PercentileBar label="npxG / 90" percentile={82.4} display="0.40 /90" />);
    const meter = screen.getByRole('meter', { name: 'npxG / 90' });
    expect(meter).toHaveAttribute('aria-valuenow', '82.4');
    expect(meter).toHaveTextContent('82');
  });
  it('says n/a instead of drawing an empty bar for an unknown percentile', () => {
    render(<PercentileBar label="Tackles" percentile={null} />);
    // An unknown percentile is not a meter (a meter must carry a value): a labelled "n/a" instead.
    expect(screen.queryByRole('meter')).not.toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Tackles: n/a' })).toHaveTextContent('n/a');
  });
});

describe('pitch card types through CardVisual', () => {
  it.each(['shot_map', 'heatmap', 'pass_map', 'defensive_map', 'radar'] as const)(
    'shows the empty reason for an empty %s card',
    (type) => {
      render(
        <CardVisual
          card={makeCard({ type, has_data: false, empty_reason: 'Nothing recorded here.' })}
        />,
      );
      expect(screen.getByRole('status')).toHaveTextContent('Nothing recorded here.');
    },
  );

  it('renders a radar card from its series', () => {
    render(
      <CardVisual
        card={makeCard({
          type: 'radar',
          title: 'Season radar',
          labels: ['A', 'B', 'C'],
          series: [{ name: 'P', values: [10, 20, 30] }],
        })}
      />,
    );
    expect(
      screen.getByRole('img', { name: /Season radar: P across 3 metrics/ }),
    ).toBeInTheDocument();
  });

  it('reads the heatmap grid from meta', () => {
    render(
      <CardVisual
        card={makeCard({
          type: 'heatmap',
          rows: [{ bx: 5, by: 2, touches: 4 }],
          meta: { grid: { cols: 6, rows: 4 } },
        })}
      />,
    );
    expect(screen.getByRole('img', { name: 'Touch heatmap: 4 touches' })).toBeInTheDocument();
  });
});
