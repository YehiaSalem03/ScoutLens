import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { buildPassNetwork, edgeWidth, PassNetwork, type NetworkPass } from './PassNetwork';

const names = new Map([
  [1, 'Ann'],
  [2, 'Bea'],
  [3, 'Cy'],
]);
const pass = (
  passerId: number,
  recipientId: number | null,
  x: number,
  y: number,
  endX: number | null = null,
  endY: number | null = null,
): NetworkPass => ({
  passerId,
  recipientId,
  x,
  y,
  endX,
  endY,
});

describe('buildPassNetwork', () => {
  it('averages the places a player played from and received at', () => {
    // Ann passes from (10,20) and (30,40); she also receives at (50,60) from Bea.
    const data = buildPassNetwork(
      [pass(1, 2, 10, 20, 70, 10), pass(1, 2, 30, 40, 70, 10), pass(2, 1, 5, 5, 50, 60)],
      names,
      1,
    );
    const ann = data.nodes.find((n) => n.id === 1);
    // x: (10 + 30 + 50) / 3, y: (20 + 40 + 60) / 3
    expect(ann).toMatchObject({ x: 30, y: 40, touches: 3 });
    const bea = data.nodes.find((n) => n.id === 2);
    // Bea: passes from (5,5), receives at (70,10) twice.
    expect(bea?.touches).toBe(3);
    expect(bea?.x).toBeCloseTo((5 + 70 + 70) / 3, 10);
  });

  it('joins a pair once, adding both directions, and hides links under the threshold', () => {
    const passes = [pass(1, 2, 10, 10), pass(2, 1, 20, 20), pass(1, 2, 12, 12), pass(1, 3, 10, 10)];
    expect(buildPassNetwork(passes, names, 3).edges).toEqual([{ a: 1, b: 2, count: 3 }]);
    expect(buildPassNetwork(passes, names, 1).edges).toHaveLength(2);
  });

  it('draws no link for a pass whose receiver is unknown, but still places its passer', () => {
    const data = buildPassNetwork([pass(1, null, 40, 40)], names, 1);
    expect(data.edges).toEqual([]);
    expect(data.nodes).toEqual([{ id: 1, name: 'Ann', x: 40, y: 40, touches: 1 }]);
  });

  it('ignores a pass to oneself', () => {
    expect(buildPassNetwork([pass(1, 1, 10, 10)], names, 1).edges).toEqual([]);
  });

  it('caps the line width', () => {
    expect(edgeWidth(1)).toBeCloseTo(0.52, 10);
    expect(edgeWidth(500)).toBe(2.6);
  });
});

describe('PassNetwork', () => {
  const data = buildPassNetwork(
    [pass(1, 2, 20, 30, 40, 30), pass(2, 1, 40, 30, 20, 30), pass(1, 2, 20, 30, 40, 30)],
    names,
    2,
  );

  it('is an image with a summary, a focusable node tooltip and a table of links', async () => {
    render(<PassNetwork data={data} />);
    expect(
      screen.getByRole('img', { name: 'Pass network: 2 players, 1 link' }),
    ).toBeInTheDocument();
    const nodes = screen.getAllByRole('graphics-symbol');
    expect(nodes).toHaveLength(2);
    // One roving tab stop, not one per node.
    expect(nodes.filter((n) => n.getAttribute('tabindex') === '0')).toHaveLength(1);
    await userEvent.tab();
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      'Ann: 3 passes played or received',
    );
    const table = screen.getByRole('table', { hidden: true });
    expect(within(table).getByText('Ann and Bea: 3 completed passes')).toBeInTheDocument();
  });

  it('draws nothing but the pitch for an empty network', () => {
    render(<PassNetwork data={{ nodes: [], edges: [] }} />);
    expect(
      screen.getByRole('img', { name: 'Pass network: 0 players, 0 links' }),
    ).toBeInTheDocument();
    expect(screen.queryAllByRole('graphics-symbol')).toHaveLength(0);
  });
});
