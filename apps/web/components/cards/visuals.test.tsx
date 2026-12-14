import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { makeCard } from '@/test/factories';
import { PercentileBarsVisual } from './visuals';

const card = makeCard({
  type: 'percentile_bars',
  rows: [
    { label: 'Shots', percentile: 88, per90: 3.2, unit: 'per 90' },
    { label: 'Pass completion', percentile: 61, total: 82.4, unit: '%' },
    { label: 'Pressing', percentile: 40 },
  ],
});

describe('PercentileBarsVisual', () => {
  it('shows the value with the percentile where the row has one', () => {
    render(<PercentileBarsVisual card={card} />);
    expect(screen.getByText('3.20 per 90')).toBeInTheDocument();
    expect(screen.getByText('82.4%')).toBeInTheDocument();
    expect(screen.getAllByRole('meter')).toHaveLength(3);
    expect(screen.getByText(/percentile among players in the same position/)).toBeInTheDocument();
  });

  it('takes a legend override, a per-row note and league-rank mode', () => {
    render(
      <PercentileBarsVisual
        card={makeCard({
          type: 'percentile_bars',
          rows: [
            {
              label: 'Field tilt',
              metric_id: 'field_tilt',
              percentile: 90,
              display: '0.61 (3rd of 20)',
            },
          ],
        })}
        rank
        term={(r) => (r.metric_id === 'field_tilt' ? 'field_tilt' : undefined)}
        note={() => 'Share of final-third passes.'}
        legend="Bar = league rank. A full bar is 1st of 20, an empty bar is last."
      />,
    );
    expect(screen.queryByText(/same position/)).not.toBeInTheDocument();
    expect(screen.getByText(/Bar = league rank/)).toBeInTheDocument();
    expect(screen.getByText('Share of final-third passes.')).toBeInTheDocument();
    expect(screen.getByLabelText(/What is field tilt/i)).toBeInTheDocument();
    expect(screen.getByRole('meter')).toHaveAttribute('aria-valuetext', '0.61 (3rd of 20)');
  });
});
