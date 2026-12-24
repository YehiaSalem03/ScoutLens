import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { makeCard } from '@/test/factories';
import { CardErrorBoundary } from './CardErrorBoundary';
import { CardVisual } from './CardVisual';

describe('CardVisual', () => {
  it('shows the empty_reason when a card has no data', () => {
    render(
      <CardVisual card={makeCard({ has_data: false, empty_reason: 'No shots in this window' })} />,
    );
    expect(screen.getByRole('status')).toHaveTextContent('No shots in this window');
  });

  it('renders kpis as a definition list', () => {
    render(
      <CardVisual
        card={makeCard({ kpis: [{ id: 'g', label: 'Goals', value: 12, hint: 'open play' }] })}
      />,
    );
    expect(screen.getByText('Goals')).toBeInTheDocument();
    expect(screen.getByText('12')).toBeInTheDocument();
    expect(screen.getByText('open play')).toBeInTheDocument();
  });

  it('renders a table using declared columns and a dash for nulls', () => {
    render(
      <CardVisual
        card={makeCard({
          type: 'table',
          meta: {
            columns: [
              { key: 'metric', label: 'Metric' },
              { key: 'value', label: 'Value' },
            ],
          },
          rows: [
            { metric: 'Shots', value: 3 },
            { metric: 'Dribbles', value: null },
          ],
        })}
      />,
    );
    expect(screen.getByRole('columnheader', { name: 'Metric' })).toBeInTheDocument();
    expect(screen.getByText('Shots')).toBeInTheDocument();
    expect(screen.getByText('–')).toBeInTheDocument();
  });

  it('renders percentile bars with the number beside the bar', () => {
    render(
      <CardVisual
        card={makeCard({
          type: 'percentile_bars',
          rows: [
            { label: 'npxG / 90', percentile: 82.4 },
            { label: 'Pressures', percentile: null },
          ],
        })}
      />,
    );
    expect(screen.getByRole('meter', { name: 'npxG / 90' })).toHaveAttribute(
      'aria-valuenow',
      '82.4',
    );
    expect(screen.getByText('82')).toBeInTheDocument();
    // An unranked value is not a meter (a meter needs a value): a labelled "n/a" figure.
    expect(screen.getByRole('img', { name: 'Pressures: n/a' })).toHaveTextContent('n/a');
  });

  it.each(['bar', 'line'] as const)(
    '%s chart exposes an accessible label and a data table',
    async (type) => {
      render(
        <CardVisual
          card={makeCard({
            type,
            title: 'Form',
            labels: ['M1', 'M2'],
            series: [{ name: 'xG', data: [0.4, null] }],
          })}
        />,
      );
      // The chart loads on demand, so its figure appears after the lazy import resolves.
      expect(
        await screen.findByRole('img', { name: /Form/ }, { timeout: 15000 }),
      ).toBeInTheDocument();
      expect(screen.getByRole('row', { name: /M2 n\/a/ })).toBeInTheDocument();
    },
    20000,
  );

  it('says so for a type the screen cannot draw yet', () => {
    render(<CardVisual card={makeCard({ type: 'pass_network', rows: [{ x: 1 }] })} />);
    expect(screen.getByRole('status')).toHaveTextContent('pass_network');
  });
});

describe('CardErrorBoundary', () => {
  it('contains a throwing card and offers a retry', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    function Boom(): never {
      throw new Error('renderer bug');
    }
    render(
      <>
        <CardErrorBoundary cardId="c1">
          <Boom />
        </CardErrorBoundary>
        <p>sibling</p>
      </>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('This card failed to render');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.getByText('sibling')).toBeInTheDocument();
    spy.mockRestore();
  });
});
