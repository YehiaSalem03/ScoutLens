import { render, screen } from '@testing-library/react';
import type { Card } from '@scoutlens/shared';
import { describe, expect, it } from 'vitest';
import { TopActionsVisual, VaepVisual } from './Vaep';

const card = (rows: Record<string, unknown>[]): Card =>
  ({ id: 'x', title: 'Card', type: 'bar', rows, meta: {}, caveats: [] }) as unknown as Card;

describe('VAEP visuals', () => {
  it('prints each group per 90 with the chance and prevention split', () => {
    render(
      <VaepVisual
        card={card([
          { group: 'pass', label: 'Passes', per90: 0.1234, offensive_per90: 0.2, defensive_per90: -0.0766, percentile: 80 },
          { group: 'other', label: 'Keeper, fouls and bad touches', per90: -0.01, offensive_per90: 0, defensive_per90: -0.01, percentile: null },
        ])}
      />,
    );
    expect(screen.getByText('+0.12 per 90')).toBeTruthy();
    expect(screen.getByText('+0.20 from chances, -0.08 from preventing them')).toBeTruthy();
    expect(screen.getByText('-0.01 per 90')).toBeTruthy();
  });

  it('says so when there are no values', () => {
    render(<VaepVisual card={card([])} />);
    expect(screen.getByText(/No action values/)).toBeTruthy();
  });

  it('links a top action to the replay at its event index and drops malformed rows', () => {
    render(
      <TopActionsVisual
        card={card([
          { event_id: 'a', match_id: 12, idx: 345, label: 'Carry', minute: 34, vaep: 0.41, opponent: 'Rivals' },
          { event_id: 'b', label: 'Broken' },
        ])}
      />,
    );
    const link = screen.getByRole('link', { name: /Watch the carry in minute 34 against Rivals/ });
    expect(link.getAttribute('href')).toBe('/matches/12/replay?from=345');
    expect(screen.queryByText('Broken')).toBeNull();
  });
});
