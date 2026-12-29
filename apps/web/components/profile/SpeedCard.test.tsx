import type { Card } from '@scoutlens/shared';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SpeedCard } from './SpeedCard';

const card = (over: Partial<Card>): Card => ({
  id: 'speed_on_ball',
  title: 'Speed on the ball',
  type: 'percentile_bars',
  subtitle: '',
  labels: [],
  series: [],
  kpis: [],
  rows: [],
  insight: '',
  insight_source: 'deterministic',
  insight_basis: '',
  suggested_questions: [],
  has_data: false,
  empty_reason: null,
  caveats: [],
  meta: { position_group: 'ST' },
  period_scope: 'snapshot',
  period: null,
  ...over,
});

describe('SpeedCard', () => {
  it('says how many of his position he is quicker than, and on how many runs', () => {
    render(
      <SpeedCard
        card={card({
          has_data: true,
          rows: [
            { percentile: (30.5 / 31) * 100, runs: 87, pool_size: 31, pool_label: '31 strikers' },
          ],
        })}
      />,
    );
    expect(screen.getByRole('meter')).toHaveAttribute(
      'aria-valuetext',
      'Quicker than 97% of 31 strikers',
    );
    expect(screen.getByText('From 87 runs with the ball.')).toBeInTheDocument();
    expect(screen.getByText(/nothing about top speed/)).toBeInTheDocument();
  });

  it('gives the reason when there is no figure', () => {
    render(<SpeedCard card={card({ empty_reason: 'Too few runs with the ball to say.' })} />);
    expect(screen.getByText('Too few runs with the ball to say.')).toBeInTheDocument();
    expect(screen.queryByRole('meter')).toBeNull();
  });

  it('is not there for a goalkeeper', () => {
    const { container } = render(<SpeedCard card={card({ meta: { position_group: 'GK' } })} />);
    expect(container).toBeEmptyDOMElement();
  });
});
