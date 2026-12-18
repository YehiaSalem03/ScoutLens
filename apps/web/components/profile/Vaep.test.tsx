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
          {
            group: 'pass',
            label: 'Passes',
            per90: 0.1234,
            offensive_per90: 0.2,
            defensive_per90: -0.0766,
            percentile: 80,
          },
          {
            group: 'other',
            label: 'Keeper, fouls and bad touches',
            per90: -0.01,
            offensive_per90: 0,
            defensive_per90: -0.01,
            percentile: null,
          },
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
          {
            event_id: 'a',
            match_id: 12,
            idx: 345,
            label: 'Carry',
            minute: 34,
            vaep: 0.41,
            opponent: 'Rivals',
          },
          { event_id: 'b', label: 'Broken' },
        ])}
      />,
    );
    const link = screen.getByRole('link', { name: /Carry.*Rivals.*Watch/ });
    expect(link.getAttribute('href')).toBe('/matches/12/replay?from=345');
    expect(screen.queryByText('Broken')).toBeNull();
  });

  it('keeps the list named and nudges a play icon beside Watch without changing the label', () => {
    render(
      <TopActionsVisual
        card={
          {
            ...card([{ event_id: 'a', match_id: 1, idx: 2, label: 'Pass', minute: 9, vaep: 0.2 }]),
            title: 'Biggest actions',
          } as Card
        }
      />,
    );
    const group = screen.getByRole('group', { name: 'Biggest actions' });
    const link = screen.getByRole('link', { name: /Pass.*Watch/ });
    expect(group).toContainElement(link);
    const icon = link.querySelector('svg');
    expect(icon).toHaveAttribute('aria-hidden', 'true');
    expect(icon?.getAttribute('class')).toContain('group-hover:translate-x-1');
  });
});
