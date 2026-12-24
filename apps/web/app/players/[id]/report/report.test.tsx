import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ReportPayload } from '@/lib/api';
import { makeCard } from '@/test/factories';
import { strings } from '@/lib/strings';
import { ReportView } from './ReportView';

vi.mock('next/link', () => ({
  default: ({ href, children, ...p }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...p}>
      {children}
    </a>
  ),
}));

const row = (over: Record<string, unknown> = {}) => ({
  metric_id: 'npxg',
  label: 'Non-penalty xG',
  family: 'scoring',
  unit: 'per90',
  kind: 'per90',
  percentile: 67,
  percentile_lo: 51,
  percentile_hi: 73,
  estimated: false,
  per90: 0.18,
  total: 6.4,
  raw_per90: null,
  sample: null,
  sample_label: null,
  noisy: false,
  ...over,
});

function metrics(rows: Record<string, unknown>[], mode = 'ranked', minutes = 900) {
  return makeCard({
    id: 'report_metrics',
    type: 'percentile_bars',
    rows,
    meta: { mode, minutes, pool_size: 40 },
  });
}

const shots = makeCard({
  id: 'shot_map',
  type: 'shot_map',
  has_data: false,
  empty_reason: 'No shots.',
});

function payload(over: Partial<ReportPayload> = {}): ReportPayload {
  return {
    header: {
      player_id: 9,
      name: 'Test Player',
      nickname: null,
      country: null,
      comp_season: '9001_1',
      competition_name: 'Synthetic League',
      season_name: '2015/2016',
      team_id: 1,
      team_name: 'Alpha FC',
      position_group: 'ST',
      role_label: null,
      minutes: 900,
      matches: 10,
      age_at_start: 24.6,
      age_source: null,
      seasons: [],
    },
    summary: {
      source: 'deterministic',
      points: [
        { id: 'type', text: 'Type sentence.' },
        { id: 'stands_out', text: 'Strength sentence.' },
        { id: 'worry', text: 'Worry sentence.' },
        { id: 'certainty', text: 'Good.' },
      ],
    },
    facts: { np_goals: 1, assists: 3 },
    cards: [metrics([row()]), shots],
    failed_cards: [],
    similar: { available: false, reason: 'Only one competition is loaded.', rows: [] },
    data_window: {
      comp_season: '9001_1',
      competition_name: 'Synthetic League',
      season_name: '2015/2016',
      matches_ingested: 4,
      matches_claimed: 4,
      data_version: 'abc123',
      built_at: '2026-01-02T00:00:00Z',
    },
    attribution: {
      text: 'Data provided by StatsBomb',
      url: 'https://example.test',
      logo_required: true,
    },
    generated_at: '2026-03-04T10:00:00.000Z',
    ...over,
  };
}

const lines = () => screen.getAllByTestId('report-metric');

describe('ReportView', () => {
  it('carries the attribution, logo, data window and generation date in the page body', () => {
    render(<ReportView report={payload()} />);
    const footer = screen.getByTestId('report-attribution');
    expect(within(footer).getByRole('img', { name: 'StatsBomb' })).toBeInTheDocument();
    expect(within(footer).getByText('Data provided by StatsBomb')).toBeInTheDocument();
    expect(footer).toHaveTextContent('Synthetic League 2015/16: 4 of 4 matches loaded');
    expect(footer).toHaveTextContent('Data version abc123, built 2026-01-02');
    expect(footer).toHaveTextContent('Generated 2026-03-04');
  });

  it('shows the header facts, the four points and both buttons', () => {
    render(<ReportView report={payload()} />);
    expect(screen.getByText('Alpha FC, Striker, age 24')).toBeInTheDocument();
    expect(screen.getByText('1 non-penalty goal')).toBeInTheDocument();
    expect(screen.getByText('3 assists')).toBeInTheDocument();
    expect(screen.getAllByRole('term').map((t) => t.textContent)).toEqual([
      'Type',
      'Stands out',
      'Worry about',
      'How sure',
    ]);
    expect(screen.getByRole('button', { name: 'Save as PDF' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeInTheDocument();
  });

  it('prints the range as numbers, or says there is none', () => {
    render(
      <ReportView
        report={payload({
          cards: [
            metrics([
              row(),
              row({ metric_id: 'sca', label: 'SCA', percentile_lo: null, percentile_hi: null }),
            ]),
            shots,
          ],
        })}
      />,
    );
    expect(screen.getByRole('heading', { name: 'Against 40 strikers' })).toBeInTheDocument();
    expect(lines()[0]).toHaveTextContent('51 to 73');
    expect(lines()[0]).toHaveTextContent('0.18');
    expect(lines()[1]).toHaveTextContent('none');
  });

  it('marks estimates, shows the raw figure and the sample of a noisy row', () => {
    render(
      <ReportView
        report={payload({
          cards: [
            metrics(
              [
                row({ estimated: true, percentile: 93, raw_per90: 0.2 }),
                row({
                  metric_id: 'aerial_win_pct',
                  label: 'Aerial win rate',
                  family: 'air',
                  kind: 'rate',
                  unit: '%',
                  percentile: null,
                  total: 55,
                  noisy: true,
                  sample: 12,
                  sample_label: 'aerial duels',
                }),
              ],
              'estimated',
              661,
            ),
            shots,
          ],
        })}
      />,
    );
    expect(screen.getByRole('heading', { name: /^Estimates against/ })).toBeInTheDocument();
    expect(lines()[0]).toHaveTextContent('~93');
    expect(lines()[0]).toHaveTextContent('0.18 (raw 0.20)');
    expect(lines()[1]).toHaveTextContent('12 aerial duels, 661 min');
    expect(lines()[1]).toHaveTextContent('55.0%');
    expect(lines()[1]).toHaveTextContent('n/a');
  });

  it('lists season totals without bars for a very short season', () => {
    render(
      <ReportView
        report={payload({
          cards: [metrics([row({ percentile: null, total: 1.25 })], 'totals', 120), shots],
        })}
      />,
    );
    expect(screen.getByRole('heading', { name: 'Season totals' })).toBeInTheDocument();
    expect(screen.queryByRole('meter')).not.toBeInTheDocument();
    expect(screen.getByText('1.3')).toBeInTheDocument();
    expect(screen.getByTestId('report-attribution')).not.toHaveTextContent('How to read this');
  });

  it('explains percentiles, and the estimate mark only when one is shown', () => {
    const { rerender } = render(<ReportView report={payload()} />);
    const footer = () => screen.getByTestId('report-attribution');
    expect(footer()).toHaveTextContent('How to read this. A percentile ranks');
    expect(footer()).not.toHaveTextContent('~ marks an estimate');
    rerender(
      <ReportView
        report={payload({ cards: [metrics([row({ estimated: true })], 'estimated', 661), shots] })}
      />,
    );
    expect(footer()).toHaveTextContent('~ marks an estimate');
  });

  it('signs a season total of goals prevented', () => {
    render(
      <ReportView
        report={payload({
          cards: [
            metrics(
              [
                row({
                  metric_id: 'gk_goals_prevented',
                  family: 'saving',
                  percentile: null,
                  total: 0.84,
                }),
              ],
              'totals',
              120,
            ),
            shots,
          ],
        })}
      />,
    );
    expect(screen.getByText('+0.8')).toBeInTheDocument();
  });

  it('gives a goalkeeper the shots faced and goals conceded', () => {
    const faced = makeCard({
      id: 'shots_faced',
      type: 'shot_map',
      rows: [{ event_id: 'a', x: 110, y: 40, xg: 0.2, is_goal: true, outcome: 'Goal' }],
    });
    render(
      <ReportView
        report={payload({
          facts: { np_goals: null, assists: null },
          cards: [
            metrics([
              row({
                metric_id: 'gk_goals_prevented',
                family: 'saving',
                sample: 30,
                sample_label: 'shots on target faced',
              }),
            ]),
            faced,
          ],
        })}
      />,
    );
    expect(lines()[0]).toHaveTextContent('30 shots on target faced, 1 goal conceded');
    expect(lines()[0]).toHaveTextContent('+0.18');
    expect(screen.getByRole('heading', { name: 'Shots on target faced' })).toBeInTheDocument();
    // Only what can be on target is in the key.
    const key = screen.getByText(strings.pitch.sizeNote).parentElement!;
    expect(key).toHaveTextContent(strings.pitch.legendShots.goal);
    expect(key).toHaveTextContent(strings.pitch.legendShots.on_target);
    expect(key).not.toHaveTextContent(strings.pitch.legendShots.blocked);
    expect(key).not.toHaveTextContent(strings.pitch.legendShots.off_target);
  });

  it('leaves shots from beyond halfway off the map and says so', () => {
    const shot = (id: string, x: number, goal = false) => ({
      event_id: id,
      x,
      y: 40,
      xg: 0.1,
      is_goal: goal,
      outcome: goal ? 'Goal' : 'Saved',
    });
    const map = (rows: Record<string, unknown>[]) =>
      payload({ cards: [metrics([row()]), makeCard({ id: 'shot_map', type: 'shot_map', rows })] });
    const { rerender } = render(<ReportView report={map([shot('a', 110), shot('b', 60)])} />);
    // A shot map of a player's own shots keeps the whole key.
    expect(screen.getByText(strings.pitch.sizeNote).parentElement).toHaveTextContent(
      strings.pitch.legendShots.off_target,
    );
    expect(screen.queryByText(/beyond halfway/)).not.toBeInTheDocument();
    rerender(<ReportView report={map([shot('a', 110), shot('b', 59.9)])} />);
    expect(screen.getByText('1 shot from beyond halfway left off.')).toBeInTheDocument();
    rerender(<ReportView report={map([shot('a', 110), shot('b', 50), shot('c', 40, true)])} />);
    expect(
      screen.getByText('2 shots from beyond halfway left off, including 1 goal.'),
    ).toBeInTheDocument();
    // With nothing else to draw, the whole pitch shows them.
    rerender(<ReportView report={map([shot('b', 50)])} />);
    expect(screen.queryByText(/beyond halfway/)).not.toBeInTheDocument();
  });

  it('draws touches for a defender', () => {
    const touches = makeCard({
      id: 'heatmap',
      type: 'heatmap',
      rows: [{ bx: 2, by: 3, touches: 7 }],
    });
    render(<ReportView report={payload({ cards: [metrics([row()]), touches] })} />);
    expect(screen.getByRole('img', { name: 'Touch heatmap: 7 touches' })).toBeInTheDocument();
  });

  it('explains empty parts and the missing similar list instead of leaving blanks', () => {
    const empty = makeCard({
      id: 'report_metrics',
      type: 'percentile_bars',
      has_data: false,
      empty_reason: 'No figures.',
    });
    render(<ReportView report={payload({ cards: [empty, shots] })} />);
    expect(screen.getByText('No figures.')).toBeInTheDocument();
    expect(screen.getByText('No shots.')).toBeInTheDocument();
    expect(screen.getByText('Only one competition is loaded.')).toBeInTheDocument();
  });

  it('names a part that failed to build', () => {
    render(
      <ReportView report={payload({ cards: [], failed_cards: ['report_metrics', 'heatmap'] })} />,
    );
    expect(screen.getByText('The figures table could not be built.')).toBeInTheDocument();
    expect(screen.getByText('The touch map could not be built.')).toBeInTheDocument();
  });

  it('lists similar players with a whole percent', () => {
    render(
      <ReportView
        report={payload({
          similar: {
            available: true,
            reason: null,
            rows: [
              {
                player_id: 3,
                name: 'Rival One',
                nickname: null,
                team_name: 'Beta FC',
                comp_season: '9001_1',
                position_group: 'ST',
                role_label: 'Poacher',
                minutes: 800,
                score: 0.912,
              },
            ],
          },
        })}
      />,
    );
    expect(screen.getByText('Rival One')).toBeInTheDocument();
    expect(screen.getByText('91% similar')).toBeInTheDocument();
    expect(screen.getByText('Beta FC, Poacher')).toBeInTheDocument();
  });
});
