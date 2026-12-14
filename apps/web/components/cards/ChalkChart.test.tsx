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
});
