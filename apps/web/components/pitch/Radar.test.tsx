import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Radar } from './Radar';

const axes = ['npxG per 90', 'Expected assists', 'Pressures', 'Dribbles'];

describe('Radar', () => {
  it('names the axes round the chart and numbers them for narrow screens', () => {
    const { container } = render(
      <Radar
        title="Season radar"
        axes={axes}
        series={[{ name: 'Mahrez', values: [90, 70, 20, null] }]}
      />,
    );
    const texts = Array.from(container.querySelectorAll('svg text'));
    const named = texts.filter((t) => t.getAttribute('class')?.includes('max-[479px]:hidden'));
    const numbered = texts.filter((t) => t.getAttribute('class')?.includes('min-[480px]:hidden'));
    // Names show from 480px up; below it only the numbers do, so no label is squeezed to unreadable.
    expect(named).toHaveLength(axes.length);
    expect(numbered.map((t) => t.textContent)).toEqual(['1', '2', '3', '4']);
  });

  it('lists every axis with its percentile below 480px, in chart order', () => {
    render(
      <Radar
        title="Season radar"
        axes={axes}
        series={[{ name: 'Mahrez', values: [90, 70, 20, null] }]}
      />,
    );
    const legend = screen.getByTestId('radar-legend');
    expect(legend.className).toContain('min-[480px]:hidden');
    const items = within(legend).getAllByRole('listitem', { hidden: true });
    expect(items.map((li) => li.textContent)).toEqual([
      '1npxG per 9090',
      '2Expected assists70',
      '3Pressures20',
      '4Dribblesn/a',
    ]);
  });

  it('keeps the data table as the text alternative', () => {
    render(
      <Radar
        title="Season radar"
        axes={axes}
        series={[{ name: 'Mahrez', values: [90, 70, 20, 5] }]}
      />,
    );
    expect(screen.getByRole('row', { name: /Pressures 20/ })).toBeInTheDocument();
  });
});
