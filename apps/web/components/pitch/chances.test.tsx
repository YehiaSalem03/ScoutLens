import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { makeCard } from '@/test/factories';
import { CardVisual } from '../cards/CardVisual';
import { PassMap } from './PassMap';
import { ChancesMap, chanceTotals } from './ChancesMap';
import { readChances } from './parse';

const chance = (o: Record<string, unknown>) => ({
  event_id: 'c1',
  match_id: 1,
  minute: 10,
  x: 80,
  y: 40,
  end_x: 105,
  end_y: 38,
  shot_xg: 0.1,
  is_assist: false,
  is_big_chance: false,
  ...o,
});

const rows = [
  chance({ event_id: 'a1', shot_xg: 0.45, is_assist: true, is_big_chance: true }),
  chance({ event_id: 'a2', shot_xg: 0.08, is_assist: true }),
  chance({ event_id: 'k1', shot_xg: 0.35, is_big_chance: true }),
  chance({ event_id: 'k2', shot_xg: 0.05 }),
  { event_id: 'bad', x: null },
];

describe('Chances created map', () => {
  it('reads the rows and drops a malformed one', () => {
    expect(readChances(rows)).toHaveLength(4);
  });

  it('totals key passes, assists, xA and big chances', () => {
    const t = chanceTotals(readChances(rows));
    expect(t.keyPasses).toBe(4);
    expect(t.assists).toBe(2);
    expect(t.bigChances).toBe(2);
    expect(t.xa).toBeCloseTo(0.93, 5);
  });

  it('narrows the map and the totals with the two toggles', async () => {
    const user = userEvent.setup();
    render(<ChancesMap rows={rows} />);
    const totals = () => within(screen.getByTestId('chance-totals'));
    expect(totals().getByText('Key passes:').nextSibling).toHaveTextContent('4');

    await user.click(screen.getByRole('checkbox', { name: 'Assists only' }));
    expect(totals().getByText('Key passes:').nextSibling).toHaveTextContent('2');
    expect(totals().getByText('Big chances created:').nextSibling).toHaveTextContent('1');

    await user.click(screen.getByRole('checkbox', { name: 'Big chances only' }));
    expect(totals().getByText('Key passes:').nextSibling).toHaveTextContent('1');
    expect(totals().getByText('Assists:').nextSibling).toHaveTextContent('1');
    expect(screen.getByRole('img', { name: /1 pass led to a shot, 1 assist/ })).toBeInTheDocument();
  });

  it('says so when the filters leave nothing', async () => {
    const user = userEvent.setup();
    render(<ChancesMap rows={[chance({ event_id: 'k2' })]} />);
    await user.click(screen.getByRole('checkbox', { name: 'Assists only' }));
    expect(screen.getByText(/None of the passes shown match/)).toBeInTheDocument();
  });

  it('is what the chances_created pass-map card draws', () => {
    render(
      <CardVisual
        card={makeCard({ id: 'chances_created', type: 'pass_map', has_data: true, rows })}
      />,
    );
    expect(screen.getByRole('checkbox', { name: 'Big chances only' })).toBeInTheDocument();
  });
});

describe('Pass map progressive toggle (regression: the flag was never filled)', () => {
  // Shaped like GET /players/:id/pitch/passes once events.is_progressive is filled by the pipeline.
  const pass = (id: string, progressive: boolean) => ({
    event_id: id,
    minute: 4,
    x: 40,
    y: 30,
    end_x: 70,
    end_y: 32,
    outcome: null,
    is_progressive: progressive,
    xt_added: 0.01,
  });
  it('counts and filters the progressive passes', async () => {
    const user = userEvent.setup();
    render(<PassMap rows={[pass('a', true), pass('b', true), pass('c', false)]} />);
    expect(screen.getByText(/Progressive passes only \(2\)/)).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox'));
    expect(screen.getByRole('img', { name: /2 passes, 2 progressive/ })).toBeInTheDocument();
  });
});
