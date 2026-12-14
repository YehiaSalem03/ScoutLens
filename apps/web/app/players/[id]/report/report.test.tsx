import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ReportPayload } from '@/lib/api';
import { makeCard } from '@/test/factories';
import { ReportView } from './ReportView';

vi.mock('next/link', () => ({
  default: ({ href, children, ...p }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...p}>
      {children}
    </a>
  ),
}));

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
      age_at_start: null,
      age_source: null,
      seasons: [],
    },
    summary: { sentences: ['Test Player is a striker for Alpha FC.'], source: 'deterministic' },
    cards: [
      makeCard({ id: 'highlights', type: 'kpi', has_data: false, empty_reason: 'Pool too small.' }),
      makeCard({ id: 'radar', type: 'radar', has_data: false, empty_reason: 'No percentiles.' }),
      makeCard({ id: 'shot_map', type: 'shot_map', has_data: false, empty_reason: 'No shots.' }),
    ],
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

describe('ReportView', () => {
  it('carries the attribution, logo, data window and generation date in the page body', () => {
    render(<ReportView report={payload()} />);
    const footer = screen.getByTestId('report-attribution');
    expect(within(footer).getByRole('img', { name: 'StatsBomb' })).toBeInTheDocument();
    expect(within(footer).getByText('Data provided by StatsBomb')).toBeInTheDocument();
    expect(footer).toHaveTextContent('4 of 4 matches loaded');
    expect(footer).toHaveTextContent('Data version abc123, built 2026-01-02');
    expect(footer).toHaveTextContent('Generated 2026-03-04');
  });

  it('explains empty cards and the missing similar list instead of leaving blanks', () => {
    render(<ReportView report={payload()} />);
    expect(screen.getByText('No percentiles.')).toBeInTheDocument();
    expect(screen.getByText('No shots.')).toBeInTheDocument();
    expect(screen.getByText('Only one competition is loaded.')).toBeInTheDocument();
  });

  it('names a card that failed to build', () => {
    render(<ReportView report={payload({ cards: [], failed_cards: ['shot_map'] })} />);
    expect(screen.getByText('The shot map card could not be built.')).toBeInTheDocument();
  });

  it('lists similar players when there are some', () => {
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
    expect(screen.getByText('Similarity 0.91')).toBeInTheDocument();
  });
});
