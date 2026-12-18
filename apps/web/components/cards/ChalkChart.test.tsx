import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ChalkChart } from './ChalkChart';

describe('ChalkChart', () => {
  it('leaves a gap for a missed match instead of drawing a zero', () => {
    const { container } = render(
      <ChalkChart
        kind="line"
        labels={['1', '2', '3']}
        series={[{ name: 'xG', data: [0.4, null, 0.6] }]}
      />,
    );
    expect(container.querySelectorAll('circle')).toHaveLength(2);
    // Two separate segments: the line is lifted across the gap.
    expect(container.querySelector('path')?.getAttribute('d')?.match(/M/g)).toHaveLength(2);
  });

  it('draws one bar per value and names each series in a legend', () => {
    const { container } = render(
      <ChalkChart
        kind="bar"
        labels={['A', 'B']}
        series={[
          { name: 'Home', data: [2, 3] },
          { name: 'Away', data: [1, null] },
        ]}
      />,
    );
    expect(container.querySelectorAll('rect')).toHaveLength(3);
    expect(screen.getByText('Home')).toBeInTheDocument();
    expect(screen.getByText('Away')).toBeInTheDocument();
  });

  it('reads out the values under the pointer', () => {
    const { container } = render(
      <ChalkChart kind="line" labels={['1', '2']} series={[{ name: 'xG', data: [0.4, 0.6] }]} />,
    );
    fireEvent.pointerMove(container.querySelector('svg')!, { clientX: 60 });
    expect(screen.getByText('xG: 0.4')).toBeInTheDocument();
  });

  it('takes the svg out of flow so the box can shrink with a narrow grid column', () => {
    const { container } = render(
      <ChalkChart kind="line" labels={['1', '2']} series={[{ name: 'xG', data: [0.4, 0.6] }]} />,
    );
    const svg = container.querySelector('svg')!;
    // Measured width goes on the svg only; an in-flow svg of that width is what held the card open.
    expect(svg.getAttribute('class')).toContain('absolute');
    const box = svg.parentElement as HTMLElement;
    expect(box.style.width).toBe('');
    expect(box.style.minWidth).toBe('');
  });

  it('draws the line in only when asked, and rests on the same geometry', () => {
    const props = {
      kind: 'line' as const,
      labels: ['1', '2', '3'],
      series: [{ name: 'xG', data: [0.4, null, 0.6] }],
    };
    const plain = render(<ChalkChart {...props} />);
    const plainD = plain.container.querySelector('path')!.getAttribute('d');
    expect(plain.container.querySelector('path[data-chalk]')).toBeNull();
    plain.unmount();
    const drawn = render(<ChalkChart {...props} drawIn />);
    const path = drawn.container.querySelector('path[data-chalk]')!;
    expect(path.getAttribute('d')).toBe(plainD);
    // The pulse rides on the last point that has a value (the third), once.
    const pulse = drawn.container.querySelectorAll('[data-testid="chart-pulse"]');
    expect(pulse).toHaveLength(1);
    expect(pulse[0]!.getAttribute('cx')).toBe(
      drawn.container.querySelectorAll('circle:not([data-testid])')[1]!.getAttribute('cx'),
    );
  });
});
