import { render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCard } from '@/test/factories';
import { MetricPanelVisual } from './MetricPanel';
import { profileVisual } from './profile-slot';

vi.mock('@number-flow/react', () => ({
  default: (props: { value: number; 'aria-label'?: string }) => {
    const Host = 'number-flow-react' as unknown as React.ElementType;
    return <Host data-value={props.value} aria-label={props['aria-label']} />;
  },
}));

/** jsdom has no IntersectionObserver; nothing scrolls into view here. */
class IdleObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}
beforeEach(() => vi.stubGlobal('IntersectionObserver', IdleObserver));
afterEach(() => vi.unstubAllGlobals());

const rows = [
  {
    metric_id: 'aerials_won',
    label: 'Aerial duels won',
    unit: 'per 90',
    kind: 'per90',
    polarity: 'higher_better',
    total: 63,
    per90: 2.41,
    percentile: 81,
    estimated: false,
  },
  {
    metric_id: 'aerials_lost',
    label: 'Aerial duels lost',
    unit: 'per 90',
    kind: 'per90',
    polarity: 'neutral',
    total: 35,
    per90: 1.34,
    percentile: 64,
    estimated: false,
  },
  {
    metric_id: 'aerial_win_pct',
    label: 'Aerial win rate',
    unit: '%',
    kind: 'rate',
    polarity: 'higher_better',
    total: 64.28571,
    per90: null,
    percentile: 70,
    estimated: false,
  },
];
const card = makeCard({ id: 'aerials', title: 'Aerial duels', type: 'table', rows });

describe('MetricPanelVisual', () => {
  it('draws the ranked metrics as percentile bars with their exact figures', () => {
    render(<MetricPanelVisual card={card} />);
    const list = screen.getByRole('list', { name: 'Aerial duels' });
    const meters = within(list).getAllByRole('meter');
    expect(meters.map((m) => m.getAttribute('aria-label'))).toEqual([
      'Aerial duels won',
      'Aerial win rate',
    ]);
    expect(screen.getByText('2.41 per 90')).toBeVisible();
    expect(screen.getByText('64.3%')).toBeVisible();
  });

  it('shows a neutral metric as a figure for context, never as a ranked bar', () => {
    render(<MetricPanelVisual card={card} />);
    expect(screen.queryByRole('meter', { name: 'Aerial duels lost' })).not.toBeInTheDocument();
    expect(screen.getByText('For context, not ranked')).toBeVisible();
    expect(screen.getByText('Aerial duels lost')).toBeVisible();
    expect(screen.getByText('1.34 per 90')).toBeVisible();
  });

  it('draws possession-adjusted counts beside the raw ones and the team share as context', () => {
    const padj = makeCard({
      id: 'possession_adjusted',
      title: 'Defending, adjusted for possession',
      type: 'table',
      rows: [
        {
          metric_id: 'tackles_won',
          label: 'Tackles won',
          unit: 'per 90',
          kind: 'per90',
          polarity: 'higher_better',
          total: 40,
          per90: 1.2,
          percentile: 55,
          estimated: false,
        },
        {
          metric_id: 'tackles_won_padj',
          label: 'Tackles won, possession-adjusted',
          unit: 'per 90',
          kind: 'per90',
          polarity: 'higher_better',
          total: 62,
          per90: 1.86,
          percentile: 80,
          estimated: false,
        },
        {
          metric_id: 'possession_share',
          label: "Team's share of passes while on the pitch",
          unit: '%',
          kind: 'rate',
          polarity: 'neutral',
          total: 62.5,
          per90: null,
          percentile: 70,
          estimated: false,
        },
      ],
    });
    render(<>{profileVisual(padj)}</>);
    const list = screen.getByRole('list', { name: 'Defending, adjusted for possession' });
    expect(
      within(list)
        .getAllByRole('meter')
        .map((m) => m.getAttribute('aria-label')),
    ).toEqual(['Tackles won', 'Tackles won, possession-adjusted']);
    expect(screen.getByText('1.86 per 90')).toBeVisible();
    expect(screen.getByText('62.5%')).toBeVisible();
    expect(
      screen.queryByRole('meter', { name: "Team's share of passes while on the pitch" }),
    ).not.toBeInTheDocument();
  });

  it('draws the chance creation card with each familiar figure above its wider one', () => {
    const row = (metric_id: string, label: string, per90: number, percentile: number) => ({
      metric_id,
      label,
      unit: 'per 90',
      kind: 'per90',
      polarity: 'higher_better',
      total: per90 * 30,
      per90,
      percentile,
      estimated: false,
    });
    const creation = makeCard({
      id: 'chance_creation',
      title: 'Chance creation',
      type: 'table',
      rows: [
        row('key_passes', 'Key passes', 1.4, 60),
        row('sca', 'Shot-creating actions', 3.1, 72),
        row('xa', 'Expected assists (xA)', 0.12, 55),
        row('xg_chain', 'xG chain', 0.45, 81),
        row('xg_buildup', 'xG buildup', 0.21, 77),
      ],
    });
    render(<>{profileVisual(creation)}</>);
    const list = screen.getByRole('list', { name: 'Chance creation' });
    expect(
      within(list)
        .getAllByRole('meter')
        .map((m) => m.getAttribute('aria-label')),
    ).toEqual([
      'Key passes',
      'Shot-creating actions',
      'Expected assists (xA)',
      'xG chain',
      'xG buildup',
    ]);
    expect(screen.getByText('3.10 per 90')).toBeVisible();
  });

  it('draws counterpresses as a bar and their share of pressures as context', () => {
    const pressing = makeCard({
      id: 'pressing',
      title: 'Pressing',
      type: 'table',
      rows: [
        {
          metric_id: 'pressures',
          label: 'Pressures',
          unit: 'per 90',
          kind: 'per90',
          polarity: 'higher_better',
          total: 600,
          per90: 20.1,
          percentile: 70,
          estimated: false,
        },
        {
          metric_id: 'counterpressures',
          label: 'Counterpressures',
          unit: 'per 90',
          kind: 'per90',
          polarity: 'higher_better',
          total: 150,
          per90: 5.02,
          percentile: 90,
          estimated: false,
        },
        {
          metric_id: 'counterpress_pct',
          label: 'Share of pressures that are counterpresses',
          unit: '%',
          kind: 'rate',
          polarity: 'neutral',
          total: 25,
          per90: null,
          percentile: 60,
          estimated: false,
        },
      ],
    });
    render(<>{profileVisual(pressing)}</>);
    const list = screen.getByRole('list', { name: 'Pressing' });
    expect(
      within(list)
        .getAllByRole('meter')
        .map((m) => m.getAttribute('aria-label')),
    ).toEqual(['Pressures', 'Counterpressures']);
    expect(screen.getByText('Share of pressures that are counterpresses')).toBeVisible();
  });

  it('draws crosses and their accuracy as bars under the crossing panel', () => {
    const crossing = makeCard({
      id: 'crossing',
      title: 'Crosses and entry passes',
      type: 'table',
      rows: [
        {
          metric_id: 'crosses',
          label: 'Crosses',
          unit: 'per 90',
          kind: 'per90',
          polarity: 'higher_better',
          total: 120,
          per90: 4.1,
          percentile: 80,
          estimated: false,
        },
        {
          metric_id: 'cross_accuracy_pct',
          label: 'Cross accuracy',
          unit: '%',
          kind: 'rate',
          polarity: 'higher_better',
          total: 27.5,
          per90: null,
          percentile: 55,
          estimated: false,
        },
      ],
    });
    render(<>{profileVisual(crossing)}</>);
    const list = screen.getByRole('list', { name: 'Crosses and entry passes' });
    expect(
      within(list)
        .getAllByRole('meter')
        .map((m) => m.getAttribute('aria-label')),
    ).toEqual(['Crosses', 'Cross accuracy']);
    expect(screen.getByText('4.10 per 90')).toBeVisible();
  });

  it('calls a season total a total when the player is under the minutes bar', () => {
    // No per-90 is published under the bar, so the row carries only its total.
    const row = (metric_id: string, label: string, kind: string, unit: string, total: number) => ({
      metric_id,
      label,
      unit,
      kind,
      polarity: 'higher_better',
      total,
      per90: null,
      percentile: null,
      estimated: false,
    });
    render(
      <MetricPanelVisual
        card={makeCard({
          id: 'crossing',
          title: 'Crosses and entry passes',
          type: 'table',
          rows: [
            row('crosses', 'Crosses', 'per90', 'per 90', 28),
            row('xg_chain', 'xG chain', 'per90', 'per 90', 4.3276),
            row('cross_accuracy_pct', 'Cross accuracy', 'rate', '%', 25),
          ],
        })}
      />,
    );
    expect(screen.getByText('28 in total')).toBeVisible();
    expect(screen.getByText('4.3 in total')).toBeVisible();
    expect(screen.getByText('25.0%')).toBeVisible();
    expect(screen.queryByText(/per 90/)).not.toBeInTheDocument();
  });

  it('is the visual the profile picks for the aerials card', () => {
    render(<>{profileVisual(card)}</>);
    expect(screen.getByRole('list', { name: 'Aerial duels' })).toBeInTheDocument();
  });
});
